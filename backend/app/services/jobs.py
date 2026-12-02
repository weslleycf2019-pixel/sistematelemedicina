"""
Tarefas automáticas, executadas a cada minuto enquanto o back-end está no ar:

  - Lembrete ao funcionário 24h e 1h antes da consulta (por e-mail e/ou SMS)
  - Aviso ao médico 15 min antes (sino + e-mail)
  - Falta automática (No-show): o funcionário não entrou na sala até
    `noshow_timeout_min` minutos depois do horário
  - Alerta semanal (segunda-feira) ao RH com os periódicos vencidos

Cada aviso é "reservado" com um UPDATE condicional antes de enviar, então nunca
sai duas vezes, mesmo que duas execuções se sobreponham. As opções ficam em
Admin → Configurações. Desligar tudo: JOBS_ENABLED=false no .env.
"""
import asyncio
import traceback
from datetime import datetime, timedelta

from sqlalchemy import or_, update
from sqlalchemy.orm import Session

from ..config import settings
from ..database import SessionLocal
from ..models import Company, Consultation, ConsultationStatus, Role, Setting, User
from .events import log_activity, notify_company, notify_user
from .mailer import MailError, send_consultation_reminder, send_notice
from .serializers import employee_out
from .sms import SmsError, sms_consultation_reminder

INTERVAL_S = 60


def _on(db: Session, key: str, default: str = "true") -> bool:
    s = db.get(Setting, key)
    return (s.value if s else default).strip().lower() == "true"


def _int(db: Session, key: str, default: int) -> int:
    s = db.get(Setting, key)
    try:
        return int(s.value) if s else default
    except ValueError:
        return default


def _claim(db: Session, c: Consultation, column: str, now: datetime) -> bool:
    """Marca o aviso como enviado só se ainda não estava; True = esta execução é a dona do envio."""
    col = getattr(Consultation, column)
    result = db.execute(update(Consultation).where(Consultation.id == c.id, col.is_(None)).values({column: now}))
    db.commit()
    return result.rowcount == 1


def _when(c: Consultation) -> str:
    return f"{c.scheduled_at:%d/%m/%Y} às {c.scheduled_at:%H:%M}"


def _remind_employees(db: Session, now: datetime) -> int:
    sent = 0
    rules = [("notify_24h", "reminder_24h_at", timedelta(hours=24), timedelta(hours=2), "amanhã"),
             ("notify_1h", "reminder_1h_at", timedelta(hours=1), timedelta(0), "em 1 hora")]
    for setting, column, window, floor, ahead in rules:
        if not _on(db, setting):
            continue
        due = (db.query(Consultation)
               .filter(Consultation.status == ConsultationStatus.agendada,
                       or_(Consultation.notify_email.is_(True), Consultation.notify_sms.is_(True)),
                       getattr(Consultation, column).is_(None),
                       Consultation.scheduled_at > now + floor, Consultation.scheduled_at <= now + window)
               .all())
        for c in due:
            e = c.employee
            by_email = bool(c.notify_email and e.email)
            by_sms = bool(c.notify_sms and e.telefone)
            if not (by_email or by_sms) or not _claim(db, c, column, now):
                continue
            # Falhas não são repetidas, para não mandar em dobro se o erro for intermitente.
            if by_email:
                try:
                    send_consultation_reminder(e.email, e.name, c.doctor.user.name, c.tipo.value, _when(c), c.token, ahead)
                    sent += 1
                except MailError as err:
                    print(f"[TeleConsult] Lembrete ({ahead}) para {e.email} falhou: {err}")
            if by_sms:
                try:
                    sms_consultation_reminder(e.telefone, c.tipo.value, _when(c), c.token, ahead)
                    sent += 1
                except SmsError as err:
                    print(f"[TeleConsult] SMS de lembrete ({ahead}) para {e.name} falhou: {err}")
    return sent


def _remind_doctors(db: Session, now: datetime) -> int:
    if not _on(db, "notify_doctor_15min"):
        return 0
    sent = 0
    due = (db.query(Consultation)
           .filter(Consultation.status.in_((ConsultationStatus.agendada, ConsultationStatus.em_espera)),
                   Consultation.doctor_reminder_at.is_(None),
                   Consultation.scheduled_at > now - timedelta(minutes=5),
                   Consultation.scheduled_at <= now + timedelta(minutes=15))
           .all())
    for c in due:
        if not _claim(db, c, "doctor_reminder_at", now):
            continue
        u = c.doctor.user
        notify_user(db, u.id, f"Consulta às {c.scheduled_at:%H:%M}: {c.employee.name} ({c.tipo.value})")
        db.commit()
        try:
            send_notice(u.email, u.name, f"Consulta às {c.scheduled_at:%H:%M}: {c.employee.name}",
                        "Sua próxima consulta está chegando",
                        [f"Paciente: {c.employee.name} ({c.company.fantasia})", f"Exame: {c.tipo.value}",
                         f"Horário: {_when(c)}"],
                        ("Abrir agenda do dia", f"{settings.frontend_url.rstrip('/')}/doctor/dashboard"))
            sent += 1
        except MailError as err:
            print(f"[TeleConsult] Aviso ao médico {u.email} falhou: {err}")
    return sent


def _mark_no_shows(db: Session, now: datetime) -> int:
    timeout = _int(db, "noshow_timeout_min", 15)
    late = (db.query(Consultation)
            .filter(Consultation.status == ConsultationStatus.agendada,
                    Consultation.scheduled_at <= now - timedelta(minutes=timeout))
            .all())
    count = 0
    for c in late:
        # Condicional: se o funcionário entrou na sala nesse meio-tempo, o status já mudou e nada acontece.
        result = db.execute(update(Consultation)
                            .where(Consultation.id == c.id, Consultation.status == ConsultationStatus.agendada)
                            .values(status=ConsultationStatus.no_show,
                                    observacoes=f"Funcionário não entrou na sala até {timeout} min após o horário (marcado automaticamente)."))
        if result.rowcount != 1:
            continue
        log_activity(db, "Consultas", f"No-show automático: {c.employee.name} ({c.tipo.value}, {_when(c)})", "Sistema", c.company)
        notify_user(db, c.doctor.user_id, f"No-show: {c.employee.name} não compareceu ({c.scheduled_at:%H:%M})")
        notify_company(db, c.company_id, f"{c.employee.name} não compareceu ao exame de {_when(c)}. Reagende se necessário.")
        db.commit()
        count += 1
    return count


def _overdue_alert(db: Session, now: datetime) -> int:
    """Uma vez por semana (segunda, a partir das 8h) avisa o RH dos periódicos vencidos."""
    if not _on(db, "alert_overdue") or now.weekday() != 0 or now.hour < 8:
        return 0
    week = now.date().isoformat()
    marker = db.get(Setting, "last_overdue_alert")
    if marker and marker.value == week:
        return 0
    if marker:
        marker.value = week
    else:
        db.add(Setting(key="last_overdue_alert", value=week))
    db.commit()
    sent = 0
    for company in db.query(Company).filter(Company.active.is_(True)):
        overdue = [e.name for e in company.employees if employee_out(e)["periodico"] == "Vencido"]
        if not overdue:
            continue
        notify_company(db, company.id, f"{len(overdue)} funcionário(s) com exame periódico vencido")
        db.commit()
        names = ", ".join(overdue[:20]) + (f" e mais {len(overdue) - 20}" if len(overdue) > 20 else "")
        for u in db.query(User).filter(User.company_id == company.id, User.role == Role.company,
                                       User.is_active.is_(True), User.company_role == "Admin"):
            try:
                send_notice(u.email, u.name, f"{len(overdue)} exame(s) periódico(s) vencido(s) — {company.fantasia}",
                            "Exames periódicos vencidos",
                            [f"{len(overdue)} funcionário(s) da {company.fantasia} estão com o exame periódico vencido:", names,
                             "Agende os exames pelo Portal da Empresa."],
                            ("Agendar exames", f"{settings.frontend_url.rstrip('/')}/company/schedule"))
                sent += 1
            except MailError as err:
                print(f"[TeleConsult] Alerta de vencidos para {u.email} falhou: {err}")
    return sent


def run_jobs(now: datetime | None = None) -> dict:
    """Executa todas as tarefas uma vez. Cada uma isolada: o erro de uma não impede as outras."""
    now = now or datetime.now()
    result = {}
    for name, job in (("lembretes", _remind_employees), ("medicos", _remind_doctors),
                      ("no_show", _mark_no_shows), ("vencidos", _overdue_alert)):
        with SessionLocal() as db:
            try:
                result[name] = job(db, now)
            except Exception:  # noqa: BLE001 — uma tarefa com erro não pode derrubar o agendador
                db.rollback()
                print(f"[TeleConsult] Erro na tarefa automática '{name}':\n{traceback.format_exc()}")
                result[name] = "erro"
    return result


async def scheduler_loop() -> None:
    while True:
        await asyncio.to_thread(run_jobs)
        await asyncio.sleep(INTERVAL_S)


def mark_covered_reminders(c: Consultation, now: datetime) -> None:
    """Ao agendar: se a consulta já está a menos de 24h/1h, o e-mail do agendamento substitui o lembrete."""
    if c.scheduled_at - now <= timedelta(hours=24):
        c.reminder_24h_at = now
    if c.scheduled_at - now <= timedelta(hours=1):
        c.reminder_1h_at = now
