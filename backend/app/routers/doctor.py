"""
ETAPA 10 — Portal do Médico (/api/doctor/...).

Agenda do dia, pré-consulta, prontuário preenchido durante a chamada,
resultado (Apto / Inapto / Apto com Restrições), emissão do ASO,
upload de documentos e configuração da agenda semanal.
"""
import uuid
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import get_current_doctor
from ..models import (
    Aso, CompanyDoctor, Consultation, ConsultationStatus, Doctor, DoctorAvailability, DoctorException,
    Document, ExamResult, User,
)
from ..schemas import DoctorProfileIn, ExceptionIn, RecordIn, ResultIn, SignIn, WeeklyAvailabilityIn
from ..services.events import log_activity, notify_admins, notify_company
from ..services.aso_pdf import build_aso_pdf
from ..services.mailer import MailError, send_notice
from ..services.ratelimit import limiter
from ..services.signing import CertificateError, inspect_certificate, sign_pdf
from ..services.rtc import rooms
from ..services.scheduling import get_setting
from ..services.serializers import DONE, WEEKDAYS, consultation_out, doctor_out
from ..services.utils import fmt_date, fmt_month_year, parse_date, start_of_week

router = APIRouter(prefix="/api/doctor", tags=["Portal do Médico"])
Doc = Depends(get_current_doctor)
RESULTS = {"apto": ExamResult.apto, "inapto": ExamResult.inapto, "restricoes": ExamResult.restricoes}


def _consultation(db: Session, doctor: Doctor, cid: int) -> Consultation:
    c = db.get(Consultation, cid)
    if c is None or c.doctor_id != doctor.id:
        raise HTTPException(404, "Consulta não encontrada")
    return c


def _status_label(c: Consultation, now: datetime) -> str:
    if c.status in DONE:
        return "Concluída"
    if c.status != ConsultationStatus.agendada:
        return c.status.value
    minutes = int((c.scheduled_at - now).total_seconds() // 60)
    if -c.duration_min <= minutes <= 5:
        return "Agora"
    if minutes < 0:
        return "Atrasada"
    return f"Em {minutes} min" if minutes < 60 else f"Em {minutes // 60}h"


# ================================================================ Agenda do dia
@router.get("/dashboard")
def dashboard(doctor: Doctor = Doc, db: Session = Depends(get_db)):
    now = datetime.now()
    start = datetime.combine(date.today(), time.min)
    today = (db.query(Consultation).filter(Consultation.doctor_id == doctor.id, Consultation.scheduled_at >= start,
                                           Consultation.scheduled_at < start + timedelta(days=1))
             .order_by(Consultation.scheduled_at).all())
    pending = (db.query(Consultation).filter(Consultation.doctor_id == doctor.id,
                                             Consultation.status == ConsultationStatus.aso_pendente)
               .order_by(Consultation.scheduled_at.desc()).all())
    waiting = [c for c in db.query(Consultation).filter(
        Consultation.doctor_id == doctor.id, Consultation.status == ConsultationStatus.em_espera)
        if rooms.is_present(c.id, "patient")]
    week0 = datetime.combine(start_of_week(date.today()), time.min)
    week = db.query(Consultation).filter(Consultation.doctor_id == doctor.id, Consultation.scheduled_at >= week0,
                                         Consultation.scheduled_at < week0 + timedelta(days=7)).all()
    return {
        "today": [{**consultation_out(c), "time": f"{c.scheduled_at:%H:%M} – {c.scheduled_at + timedelta(minutes=c.duration_min):%H:%M}",
                   "label": _status_label(c, now)} for c in today],
        "waiting": [{**consultation_out(c), "minutes": int((now - c.waiting_since).total_seconds() // 60)
                     if c.waiting_since else 0} for c in waiting],
        "pending": [{"id": c.id, "name": c.employee.name, "type": c.tipo.value, "date": c.scheduled_at.strftime("%d/%m")}
                    for c in pending],
        "week": {"agendadas": len(week), "realizadas": sum(1 for c in week if c.status in DONE),
                 "noshow": sum(1 for c in week if c.status == ConsultationStatus.no_show),
                 "asos": sum(1 for c in week if c.status == ConsultationStatus.aso_emitido)},
    }


@router.get("/consultations")
def consultations(doctor: Doctor = Doc, db: Session = Depends(get_db)):
    items = (db.query(Consultation).filter(Consultation.doctor_id == doctor.id)
             .order_by(Consultation.scheduled_at.desc()).all())
    return [consultation_out(c) for c in items]


@router.get("/consultations/{cid}")
def consultation_detail(cid: int, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    """Tudo que a tela de pré-consulta / ferramentas do vídeo precisam."""
    c = _consultation(db, doctor, cid)
    e = c.employee
    previous = sorted((x for x in e.consultations if x.id != c.id and x.status in DONE),
                      key=lambda x: x.scheduled_at, reverse=True)
    coord = next((l.doctor for l in c.company.doctor_links if l.coordenador), None)
    today = date.today()
    return {
        "consultation": consultation_out(c, include_record=True, include_token=True),
        "patient": {"name": e.name, "idade": consultation_out(c)["idade"], "sexo": e.sexo or "—", "cpf": e.cpf,
                    "cargo": e.position.name if e.position else "—",
                    "dept": e.position.department.name if e.position else "—",
                    "empresa": c.company.fantasia, "admissao": fmt_date(e.admissao)},
        "asos": [{"date": fmt_date(x.scheduled_at), "type": x.tipo.value,
                  "result": x.resultado.value if x.resultado else "—"} for x in previous if x.aso],
        "records": [{"date": fmt_date(x.scheduled_at), "doctor": x.doctor.user.name, "type": x.tipo.value,
                     "result": x.resultado.value if x.resultado else "—",
                     "summary": f"Queixa: {x.queixa or '—'}. Conduta: {x.conduta or '—'}"} for x in previous],
        "exams": [{"name": x.name, "status": f"Realizado {fmt_date(x.performed_at)} — {x.result}" if x.performed_at
                   else "Não realizado", "ok": bool(x.valid_until and x.valid_until >= today),
                   "date": fmt_date(x.performed_at), "result": x.result or "—", "valid": fmt_date(x.valid_until)}
                  for x in e.exams],
        "documents": [{"id": d.id, "name": d.name, "size": d.size, "kind": d.kind} for d in c.documents],
        "coordinator": {"name": coord.user.name, "crm": coord.crm_label} if coord else None,
        "patient_online": rooms.is_present(c.id, "patient"),
    }


@router.put("/consultations/{cid}/record")
def save_record(cid: int, body: RecordIn, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    c = _consultation(db, doctor, cid)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    db.commit()
    return {"ok": True}


@router.post("/consultations/{cid}/start")
def start(cid: int, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    c = _consultation(db, doctor, cid)
    if c.status in DONE or c.status in (ConsultationStatus.cancelada, ConsultationStatus.no_show):
        raise HTTPException(400, "Esta consulta já foi encerrada")
    if c.status != ConsultationStatus.em_andamento:
        c.status = ConsultationStatus.em_andamento
        c.started_at = c.started_at or datetime.now()
        log_activity(db, "Consultas", f"{doctor.user.name} iniciou consulta com {c.employee.name} ({c.tipo.value})",
                     doctor.user.name, c.company)
        db.commit()
    return consultation_out(c)


@router.post("/consultations/{cid}/finish")
async def finish(cid: int, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    c = _consultation(db, doctor, cid)
    if c.status not in DONE:
        c.status = ConsultationStatus.aso_pendente
        c.started_at = c.started_at or datetime.now()
        c.ended_at = datetime.now()
        log_activity(db, "Consultas", f"{doctor.user.name} finalizou consulta com {c.employee.name} ({c.tipo.value})",
                     doctor.user.name, c.company)
        db.commit()
    await rooms.broadcast(c.id, {"type": "call-ended"})  # avisa o paciente para sair da chamada
    return consultation_out(c)


@router.post("/consultations/{cid}/no-show")
def no_show(cid: int, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    c = _consultation(db, doctor, cid)
    if c.status not in (ConsultationStatus.agendada, ConsultationStatus.em_espera, ConsultationStatus.em_andamento):
        raise HTTPException(400, "Esta consulta já foi encerrada")
    c.status = ConsultationStatus.no_show
    c.observacoes = "Funcionário não compareceu."
    db.commit()
    return consultation_out(c)


@router.post("/consultations/{cid}/result")
def save_result(cid: int, body: ResultIn, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    c = _consultation(db, doctor, cid)
    if body.resultado in ("inapto", "restricoes") and not (body.restricoes or "").strip():
        raise HTTPException(400, "Descreva as restrições")
    c.resultado = RESULTS[body.resultado]
    c.restricoes = (body.restricoes or "").strip() or None
    if body.observacoes is not None:
        c.observacoes = body.observacoes
    if c.status not in DONE:
        c.status = ConsultationStatus.aso_pendente
        c.ended_at = c.ended_at or datetime.now()
    db.commit()
    return consultation_out(c)


@router.post("/consultations/{cid}/aso", status_code=201)
def issue_aso(cid: int, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    c = _consultation(db, doctor, cid)
    if c.resultado is None:
        raise HTTPException(400, "Salve o resultado antes de emitir o ASO")
    if c.aso:
        return {"aso_id": c.aso.id}
    coord = next((l.doctor for l in c.company.doctor_links if l.coordenador), doctor)
    aso = Aso(consultation_id=c.id, coordinator_name=coord.user.name, coordinator_crm=coord.crm_label)
    db.add(aso)
    c.status = ConsultationStatus.aso_emitido
    log_activity(db, "ASO", f"{doctor.user.name} emitiu ASO para {c.employee.name} — {c.resultado.value} ({c.tipo.value})",
                 doctor.user.name, c.company)
    notify_company_on = get_setting(db, "notify_company_aso", "true") == "true"
    if notify_company_on:
        notify_company(db, c.company_id, f"ASO de {c.employee.name} disponível para download")
    if c.resultado == ExamResult.inapto:  # resultado inapto sempre avisa o RH
        notify_company(db, c.company_id, f"Resultado INAPTO: {c.employee.name} — requer atenção do RH")
    notify_admins(db, f"{doctor.user.name} finalizou consulta com {c.employee.name}")
    db.commit()
    if notify_company_on:
        _email_company_aso(db, c)
    _email_employee_aso(c)
    return {"aso_id": aso.id}


def _email_employee_aso(c: Consultation) -> None:
    """Avisa o funcionário (sem anexo: o PDF tem dados de saúde e fica na Área do Funcionário, com login)."""
    e = c.employee
    if not e.email:
        return
    try:
        send_notice(e.email, e.name, "Seu ASO está disponível", "Seu ASO está disponível",
                    [f"O Atestado de Saúde Ocupacional do seu exame {c.tipo.value.lower()} foi emitido.",
                     "Para ver e baixar, entre na Área do Funcionário com seu e-mail ou CPF."],
                    ("Abrir Área do Funcionário", f"{settings.frontend_url.rstrip('/')}/employee"))
    except MailError as err:
        print(f"[TeleConsult] Aviso de ASO para o funcionário {e.email} falhou: {err}")


def _email_company_aso(db: Session, c: Consultation) -> None:
    """E-mail ao RH (usuários Admin da empresa). Falha no envio não desfaz a emissão do ASO."""
    url = f"{settings.frontend_url.rstrip('/')}/company/asos"
    lines = [f"O ASO de {c.employee.name} ({c.tipo.value}) foi emitido.", f"Resultado: {c.resultado.value}."]
    if c.restricoes:
        lines.append(f"Restrições: {c.restricoes}")
    for u in db.query(User).filter(User.company_id == c.company_id, User.is_active.is_(True), User.company_role == "Admin"):
        try:
            send_notice(u.email, u.name, f"ASO emitido: {c.employee.name} — {c.resultado.value}", "ASO disponível",
                        lines, ("Ver ASOs", url))
        except MailError as e:
            print(f"[TeleConsult] Aviso de ASO para {u.email} falhou: {e}")


# ================================================================ Certificado digital e assinatura do ASO
@router.post("/certificate")
async def upload_certificate(file: UploadFile = File(...), password: str = Form(...),
                             doctor: Doctor = Doc, db: Session = Depends(get_db)):
    """Recebe o certificado A1 (.pfx/.p12). A senha só confere o arquivo e NÃO é guardada."""
    limiter.check(f"cert:{doctor.id}", 5, 15 * 60, "Muitas tentativas com o certificado.")
    content = await file.read()
    if len(content) > 100 * 1024:
        raise HTTPException(413, "Arquivo grande demais para um certificado A1")
    try:
        info = inspect_certificate(content, password)
    except CertificateError as e:
        limiter.hit(f"cert:{doctor.id}")
        raise HTTPException(400, str(e))
    doctor.cert_pfx, doctor.cert_subject, doctor.cert_valid_until = content, info.subject, info.valid_until
    log_activity(db, "Auth", f"{doctor.user.name} cadastrou certificado digital ({info.subject}, válido até {info.valid_until:%d/%m/%Y})",
                 doctor.user.name)
    db.commit()
    return {"subject": info.subject, "issuer": info.issuer, "valid_until": fmt_date(info.valid_until.date()),
            "icp_brasil": info.icp_brasil}


@router.delete("/certificate")
def delete_certificate(doctor: Doctor = Doc, db: Session = Depends(get_db)):
    doctor.cert_pfx = doctor.cert_subject = doctor.cert_valid_until = None
    log_activity(db, "Auth", f"{doctor.user.name} removeu o certificado digital", doctor.user.name)
    db.commit()
    return {"ok": True}


@router.post("/asos/{aso_id}/sign")
def sign_aso(aso_id: int, body: SignIn, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    aso = db.get(Aso, aso_id)
    if aso is None or aso.consultation.doctor_id != doctor.id:
        raise HTTPException(404, "ASO não encontrado")
    if aso.signed_pdf is not None:
        return {"ok": True, "signed_at": fmt_date(aso.signed_at.date()), "already": True}
    if doctor.cert_pfx is None:
        raise HTTPException(400, "Cadastre seu certificado digital A1 em Perfil antes de assinar")
    limiter.check(f"cert:{doctor.id}", 5, 15 * 60, "Muitas tentativas com o certificado.")
    signed_at = datetime.now()
    pdf = build_aso_pdf(aso, signer_subject=doctor.cert_subject, signed_at=signed_at)
    try:
        signed = sign_pdf(pdf, doctor.cert_pfx, body.password,
                          reason=f"ASO nº {aso.id:06d} — {doctor.user.name} ({doctor.crm_label})",
                          location=f"{doctor.cidade or 'Brasil'}")
    except CertificateError as e:
        limiter.hit(f"cert:{doctor.id}")
        raise HTTPException(400, str(e))
    aso.signed_pdf, aso.signed_at, aso.signer_subject = signed, signed_at, doctor.cert_subject
    log_activity(db, "ASO", f"{doctor.user.name} assinou digitalmente o ASO nº {aso.id:06d} de {aso.consultation.employee.name}",
                 doctor.user.name, aso.consultation.company)
    db.commit()
    return {"ok": True, "signed_at": fmt_date(signed_at.date())}


@router.post("/consultations/{cid}/documents", status_code=201)
async def upload_document(cid: int, file: UploadFile = File(...), kind: str = Form("Receitas"),
                          doctor: Doctor = Doc, db: Session = Depends(get_db)):
    c = _consultation(db, doctor, cid)
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(413, "Arquivo maior que 10MB")
    safe_name = (file.filename or "documento").replace("/", "_").replace("\\", "_")
    stored = f"{uuid.uuid4().hex}_{safe_name}"
    (settings.upload_dir / stored).write_bytes(content)
    # Guarda só o nome do arquivo: a pasta de uploads muda entre computador e servidor.
    doc = Document(consultation_id=c.id, employee_id=c.employee_id, name=safe_name,
                   kind=kind if kind in ("Receitas", "Laudos") else "Receitas", path=stored, size=len(content))
    db.add(doc)
    db.commit()
    return {"id": doc.id, "name": doc.name, "size": doc.size, "kind": doc.kind}


# ================================================================ Minha Agenda
@router.get("/schedule")
def get_schedule(doctor: Doctor = Doc, db: Session = Depends(get_db)):
    days = {d: [] for d in WEEKDAYS}
    for a in sorted(doctor.availability, key=lambda a: (a.weekday, a.start)):
        days[WEEKDAYS[a.weekday]].append({"start": a.start.strftime("%H:%M"), "end": a.end.strftime("%H:%M")})
    exceptions = (db.query(DoctorException).filter(DoctorException.doctor_id == doctor.id,
                                                   DoctorException.day >= date.today())
                  .order_by(DoctorException.day).all())
    return {"days": days, "exceptions": [{"id": x.id, "date": fmt_date(x.day), "reason": x.reason,
                                          "type": "Dia inteiro" if x.all_day else f"{x.start:%H:%M}–{x.end:%H:%M}"}
                                         for x in exceptions]}


@router.put("/schedule")
def save_schedule(body: WeeklyAvailabilityIn, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    db.query(DoctorAvailability).filter(DoctorAvailability.doctor_id == doctor.id).delete()
    for day, blocks in body.days.items():
        if day not in WEEKDAYS:
            raise HTTPException(400, f"Dia inválido: {day}")
        for b in blocks:
            start, end = time.fromisoformat(b.start), time.fromisoformat(b.end)
            if start >= end:
                raise HTTPException(400, f"Bloco inválido em {day}: início deve ser antes do fim")
            db.add(DoctorAvailability(doctor_id=doctor.id, weekday=WEEKDAYS.index(day), start=start, end=end))
    log_activity(db, "Consultas", f"{doctor.user.name} atualizou disponibilidade", doctor.user.name)
    db.commit()
    db.refresh(doctor)
    return get_schedule(doctor, db)


@router.post("/exceptions", status_code=201)
def add_exception(body: ExceptionIn, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    try:
        day = parse_date(body.date)
    except ValueError:
        raise HTTPException(400, "Data inválida. Use DD/MM/AAAA")
    ex = DoctorException(doctor_id=doctor.id, day=day, reason=body.reason.strip(), all_day=body.all_day)
    if not body.all_day:
        if not body.start or not body.end or body.start >= body.end:
            raise HTTPException(400, "Informe um intervalo de horário válido")
        ex.start, ex.end = time.fromisoformat(body.start), time.fromisoformat(body.end)
    db.add(ex)
    db.commit()
    return {"id": ex.id}


@router.delete("/exceptions/{ex_id}")
def delete_exception(ex_id: int, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    ex = db.get(DoctorException, ex_id)
    if ex is None or ex.doctor_id != doctor.id:
        raise HTTPException(404, "Exceção não encontrada")
    db.delete(ex)
    db.commit()
    return {"ok": True}


# ================================================================ Perfil
@router.get("/profile")
def profile(doctor: Doctor = Doc, db: Session = Depends(get_db)):
    done = db.query(Consultation).filter(Consultation.doctor_id == doctor.id, Consultation.status.in_(DONE)).count()
    asos = db.query(Aso).join(Consultation).filter(Consultation.doctor_id == doctor.id).count()
    links = db.query(CompanyDoctor).filter(CompanyDoctor.doctor_id == doctor.id).all()
    return {**doctor_out(doctor, done), "asos": asos,
            "desde_longo": fmt_month_year(doctor.created_at),
            "companies": [{"name": l.company.razao, "func": sum(1 for e in l.company.employees if e.status.value != "Desligado"),
                           "since": fmt_month_year(l.since)} for l in links]}


@router.put("/profile")
def update_profile(body: DoctorProfileIn, doctor: Doctor = Doc, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if db.query(User).filter(User.email == email, User.id != doctor.user_id).first():
        raise HTTPException(409, "Email já utilizado")
    doctor.user.name, doctor.user.email = body.name.strip(), email
    doctor.telefone, doctor.cidade, doctor.bio = body.telefone, body.cidade, body.bio
    db.commit()
    return profile(doctor, db)
