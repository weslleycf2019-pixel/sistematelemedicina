"""
Agenda: calcula os horários livres de um médico em um dia e cria a consulta.

Horários livres = blocos de disponibilidade semanal do médico
                  − exceções (bloqueios) daquele dia
                  − consultas já marcadas
                  − horários que já passaram
"""
from datetime import date, datetime, time, timedelta

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..models import (
    Company, CompanyDoctor, Consultation, ConsultationStatus, Doctor, DoctorException, Employee,
    ExamType, Setting,
)
from ..security import new_magic_token
from .jobs import mark_covered_reminders
from .mailer import MailError, send_consultation_cancelled, send_consultation_link
from .sms import SmsError, sms_consultation_cancelled, sms_consultation_link

EXAM_IDS = {
    "admissional": ExamType.admissional, "periodico": ExamType.periodico, "retorno": ExamType.retorno,
    "mudanca": ExamType.mudanca, "demissional": ExamType.demissional,
}
EXAM_KEYS = {v: k for k, v in EXAM_IDS.items()}
ACTIVE = (ConsultationStatus.agendada, ConsultationStatus.em_espera, ConsultationStatus.em_andamento)


def get_setting(db: Session, key: str, default: str) -> str:
    s = db.get(Setting, key)
    return s.value if s else default


def slot_minutes(db: Session) -> int:
    return int(get_setting(db, "slot_minutes", "30"))


def day_slots(db: Session, doctor: Doctor, day: date) -> list[dict]:
    """Lista todos os slots do dia com a flag `available`."""
    step = timedelta(minutes=slot_minutes(db))
    blocks = [a for a in doctor.availability if a.weekday == day.weekday()]
    exceptions = db.query(DoctorException).filter(DoctorException.doctor_id == doctor.id,
                                                  DoctorException.day == day).all()
    taken = {c.scheduled_at.strftime("%H:%M") for c in db.query(Consultation).filter(
        Consultation.doctor_id == doctor.id, Consultation.status.in_(ACTIVE),
        Consultation.scheduled_at >= datetime.combine(day, time.min),
        Consultation.scheduled_at < datetime.combine(day + timedelta(days=1), time.min))}
    now = datetime.now()
    slots = []
    for block in sorted(blocks, key=lambda b: b.start):
        cur = datetime.combine(day, block.start)
        end = datetime.combine(day, block.end)
        while cur + step <= end:
            label = cur.strftime("%H:%M")
            blocked = any(ex.all_day or (ex.start and ex.end and ex.start <= cur.time() < ex.end) for ex in exceptions)
            slots.append({"time": label, "available": not blocked and label not in taken and cur > now})
            cur += step
    return slots


def create_consultation(db: Session, company: Company, employee: Employee, doctor: Doctor, tipo: str,
                        when: datetime, notify_email: bool = True, notify_sms: bool = True) -> Consultation:
    if tipo not in EXAM_IDS:
        raise HTTPException(400, "Tipo de exame inválido")
    if employee.company_id != company.id:
        raise HTTPException(400, "Funcionário não pertence a esta empresa")
    if not db.query(CompanyDoctor).filter_by(company_id=company.id, doctor_id=doctor.id).first():
        raise HTTPException(400, "Médico não vinculado a esta empresa")
    if not doctor.user.is_active:
        raise HTTPException(400, "Médico desativado")
    slot = next((s for s in day_slots(db, doctor, when.date()) if s["time"] == when.strftime("%H:%M")), None)
    if slot is None or not slot["available"]:
        raise HTTPException(409, "Horário indisponível")

    link_hours = int(get_setting(db, "link_validity_hours", "24"))
    consultation = Consultation(
        employee_id=employee.id, doctor_id=doctor.id, company_id=company.id, tipo=EXAM_IDS[tipo],
        scheduled_at=when, duration_min=slot_minutes(db), token=new_magic_token(),
        token_expires_at=when + timedelta(hours=link_hours),
        notify_email=notify_email, notify_sms=notify_sms,
    )
    mark_covered_reminders(consultation, datetime.now())
    db.add(consultation)
    db.flush()
    return consultation


def when_label(c: Consultation) -> str:
    return f"{c.scheduled_at:%d/%m/%Y} às {c.scheduled_at:%H:%M}"


def _require_scheduled(c: Consultation) -> None:
    if c.status != ConsultationStatus.agendada:
        raise HTTPException(409, f"Só consultas agendadas podem ser alteradas (esta está \"{c.status.value}\")")


def cancel_consultation(c: Consultation, reason: str | None) -> None:
    """Cancela a consulta. O link do funcionário deixa de funcionar (status Cancelada)."""
    _require_scheduled(c)
    c.status = ConsultationStatus.cancelada
    c.observacoes = f"Cancelada: {reason}" if reason else "Cancelada"


def reschedule_consultation(db: Session, c: Consultation, doctor: Doctor, when: datetime,
                            notify_email: bool, notify_sms: bool) -> Consultation:
    """Remarca: a consulta antiga vira "Cancelada" (fica no histórico) e é criada uma nova, com link novo.

    Se o novo horário estiver ocupado, create_consultation lança 409 e nada é gravado (não há commit).
    """
    _require_scheduled(c)
    c.status = ConsultationStatus.cancelada  # libera o horário antigo antes de validar o novo
    db.flush()
    new = create_consultation(db, c.company, c.employee, doctor, EXAM_KEYS[c.tipo], when, notify_email, notify_sms)
    c.observacoes = f"Remarcada para {new.scheduled_at:%d/%m/%Y %H:%M} (consulta #{new.id:04d})"
    return new


def notify_employee_scheduled(c: Consultation, rescheduled: bool = False) -> dict:
    """Envia o link da consulta por e-mail e/ou SMS, conforme marcado no agendamento.

    A consulta já está gravada: falhas viram avisos na resposta (o RH pode copiar o link e mandar).
    """
    e = c.employee
    out: dict = {"email_sent": False, "email_error": None, "sms_sent": False, "sms_error": None}
    if c.notify_email:
        if not e.email:
            out["email_error"] = "Funcionário sem e-mail cadastrado"
        else:
            try:
                out["email_sent"] = send_consultation_link(e.email, e.name, c.company.fantasia, c.doctor.user.name,
                                                           c.tipo.value, when_label(c), c.token, rescheduled)
                if not out["email_sent"]:
                    out["email_error"] = "E-mail não configurado no servidor"
            except MailError as err:
                out["email_error"] = f"Não foi possível enviar o e-mail para {e.email}: {err}"
    if c.notify_sms:
        if not e.telefone:
            out["sms_error"] = "Funcionário sem telefone cadastrado"
        else:
            try:
                out["sms_sent"] = sms_consultation_link(e.telefone, c.tipo.value, when_label(c), c.token, rescheduled)
                if not out["sms_sent"]:
                    out["sms_error"] = "SMS não configurado no servidor"
            except SmsError as err:
                out["sms_error"] = f"Não foi possível enviar o SMS: {err}"
    if not (out["email_sent"] or out["sms_sent"]):
        print(f"[TeleConsult] Link da teleconsulta de {e.name}: /consultation/{c.token}")
    return out


def notify_employee_cancelled(c: Consultation, reason: str | None) -> None:
    """Avisa o funcionário do cancelamento pelos mesmos canais escolhidos no agendamento (melhor esforço)."""
    e = c.employee
    if c.notify_email and e.email:
        try:
            send_consultation_cancelled(e.email, e.name, c.company.fantasia, c.tipo.value, when_label(c), reason)
        except MailError as err:
            print(f"[TeleConsult] Aviso de cancelamento para {e.email} falhou: {err}")
    if c.notify_sms and e.telefone:
        try:
            sms_consultation_cancelled(e.telefone, c.tipo.value, when_label(c))
        except SmsError as err:
            print(f"[TeleConsult] SMS de cancelamento para {e.name} falhou: {err}")
