"""
ETAPA 8 — Painel Administrativo (/api/admin/...).

Somente usuários com perfil "admin". Gerencia toda a plataforma:
empresas, médicos, funcionários, consultas, relatórios, log e configurações.
"""
import secrets
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import require_role
from ..models import (
    ActivityLog, Aso, Company, CompanyDoctor, ComplementaryExam, Consultation, ConsultationStatus, Doctor,
    DoctorAvailability, Employee, EmployeeStatus, Risk, Role, Setting, User, position_risks,
)
from ..schemas import (
    ChangeEmailIn, CompanyIn, CompanyRoleIn, CompanyStatusIn, DoctorIn, HorariosIn, DoctorStatusIn, EmployeeUpdate, ExamIn,
    InviteUserIn, LinkDoctorIn, RiskIn, SettingsIn, UserStatusIn,
)
from ..security import hash_password, set_password
from ..services.employees import update_employee
from ..services.events import log_activity, notify_admins
from ..services.exams import apply_exam, employee_exams, exam_out
from ..services.mailer import MailError, send_invite
from ..services.sst import esocial_profile
from ..services.serializers import (
    DONE, company_out, consultation_out, doctor_out, employee_out,
)
from ..services.utils import fmt_date, fmt_datetime, time_ago

router = APIRouter(prefix="/api/admin", tags=["Admin"])
Admin = Depends(require_role(Role.admin))

DEFAULT_SETTINGS = {
    "platform_name": "TeleConsult", "primary_color": "#0F766E", "slot_minutes": "30",
    "link_validity_hours": "24", "download_validity_days": "30", "noshow_timeout_min": "15",
    "price_per_exam": "150", "notify_24h": "true", "notify_1h": "true", "notify_doctor_15min": "true",
    "notify_company_aso": "true", "alert_overdue": "true",
}
RISK_COLORS = {"Físico": "info", "Químico": "purple", "Ergonômico": "warning", "Acidente": "danger", "Biológico": "danger"}


def _temp_password() -> str:
    return secrets.token_urlsafe(9)


def _create_user(db: Session, name: str, email: str, role: Role, **extra) -> tuple[User, dict]:
    """Cria o usuário com senha provisória e envia o convite por e-mail.

    Retorna o usuário e os campos a acrescentar na resposta da API. Se o e-mail
    falhar, responde 502 e NADA é salvo (a requisição não chega ao commit).
    """
    email = email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, f"Já existe um usuário com o email {email}")
    password = _temp_password()
    user = User(name=name.strip(), email=email, role=role, password_hash=hash_password(password), **extra)
    db.add(user)
    db.flush()
    try:
        sent = send_invite(email, user.name, role.value, password)
    except MailError as e:
        raise HTTPException(502, f"Não foi possível enviar o convite para {email}: {e}. Nada foi salvo.")
    if not sent:
        print(f"[TeleConsult] Convite para {email} — senha provisória: {password}")
    response: dict = {"email_sent": sent}
    if settings.dev_mode:
        response["temp_password"] = password
    return user, response


# ================================================================ Dashboard
@router.get("/dashboard")
def dashboard(_: User = Admin, db: Session = Depends(get_db)):
    today = date.today()
    start_today = datetime.combine(today, time.min)
    month_start = datetime.combine(today.replace(day=1), time.min)
    today_q = db.query(Consultation).filter(Consultation.scheduled_at >= start_today,
                                            Consultation.scheduled_at < start_today + timedelta(days=1))
    employees = db.query(Employee).filter(Employee.status != EmployeeStatus.desligado).all()
    overdue = sum(1 for e in employees if employee_out(e)["periodico"] in ("Vencido",))
    recent = db.query(Consultation).order_by(Consultation.scheduled_at.desc()).limit(8).all()
    activity = (db.query(ActivityLog).filter(ActivityLog.created_at >= start_today)
                .order_by(ActivityLog.created_at.desc()).limit(10).all())
    return {
        "stats": {
            "empresas_ativas": db.query(Company).filter(Company.active.is_(True)).count(),
            "consultas_hoje": today_q.count(),
            "em_andamento": today_q.filter(Consultation.status == ConsultationStatus.em_andamento).count(),
            "funcionarios": len(employees),
            "novos_mes": db.query(Employee).filter(Employee.created_at >= month_start).count(),
            "asos_mes": db.query(Aso).filter(Aso.issued_at >= month_start).count(),
        },
        "recentes": [consultation_out(c) for c in recent],
        "atividade": [{"time": a.created_at.strftime("%H:%M"), "text": a.description,
                       "detail": a.type if a.company_name == "—" else f"{a.type} · {a.company_name}"} for a in activity],
        "pendencias": {
            "asos_pendentes": db.query(Consultation).filter(Consultation.status == ConsultationStatus.aso_pendente).count(),
            "periodicos_vencidos": overdue,
            "esocial_pendente": db.query(Aso).filter(Aso.esocial_sent.is_(False)).count(),
        },
    }


# ================================================================ Empresas
@router.get("/companies")
def list_companies(q: str = "", _: User = Admin, db: Session = Depends(get_db)):
    query = db.query(Company)
    if q:
        like = f"%{q}%"
        query = query.filter((Company.razao.ilike(like)) | (Company.fantasia.ilike(like)) | (Company.cnpj.ilike(like)))
    return [company_out(c) for c in query.order_by(Company.fantasia).all()]


@router.post("/companies", status_code=201)
def create_company(body: CompanyIn, user: User = Admin, db: Session = Depends(get_db)):
    if db.query(Company).filter(Company.cnpj == body.cnpj).first():
        raise HTTPException(409, "CNPJ já cadastrado")
    data = body.model_dump(exclude={"gestor_nome", "gestor_email"})
    data["fantasia"] = data.get("fantasia") or body.razao
    company = Company(**data)
    db.add(company)
    db.flush()
    extra = {}
    if body.gestor_email:
        _, extra = _create_user(db, body.gestor_nome or "Gestor de RH", body.gestor_email, Role.company,
                                company_id=company.id, company_role="Admin")
    log_activity(db, "Empresas", f"Empresa {company.fantasia} cadastrada no sistema", user.name, company)
    notify_admins(db, f"Nova empresa cadastrada: {company.fantasia}")
    db.commit()
    return {**company_out(company), **extra}


def _get_company(db: Session, company_id: int) -> Company:
    company = db.get(Company, company_id)
    if company is None:
        raise HTTPException(404, "Empresa não encontrada")
    return company


@router.get("/companies/{company_id}")
def company_detail(company_id: int, _: User = Admin, db: Session = Depends(get_db)):
    c = _get_company(db, company_id)
    employees = [employee_out(e) for e in c.employees]
    consultations = db.query(Consultation).filter(Consultation.company_id == c.id).all()
    week_end = datetime.now() + timedelta(days=7)
    return {
        "company": company_out(c),
        "stats": {
            "funcionarios": sum(1 for e in employees if e["status"] != "Desligado"),
            "consultas": sum(1 for x in consultations if x.status in DONE),
            "asos": sum(1 for x in consultations if x.aso is not None),
            "vencidos": sum(1 for e in employees if e["periodico"] == "Vencido"),
        },
        "alerts": {
            "vencidos": sum(1 for e in employees if e["periodico"] == "Vencido"),
            "asos_pendentes": sum(1 for x in consultations if x.status == ConsultationStatus.aso_pendente),
            "agendadas_semana": sum(1 for x in consultations if x.status == ConsultationStatus.agendada
                                    and datetime.now() <= x.scheduled_at <= week_end),
        },
        "employees": employees,
        "doctors": [{"id": l.doctor.id, "name": l.doctor.user.name, "crm": l.doctor.crm_label,
                     "esp": l.doctor.especialidade, "coord": l.coordenador, "desde": fmt_date(l.since)}
                    for l in c.doctor_links],
        "users": [{"id": u.id, "name": u.name, "email": u.email, "role": u.company_role or "Operador",
                   "active": u.is_active,
                   "acesso": time_ago(u.last_login) if u.last_login else "Nunca acessou"} for u in c.users],
    }


@router.put("/companies/{company_id}")
def update_company(company_id: int, body: CompanyIn, user: User = Admin, db: Session = Depends(get_db)):
    c = _get_company(db, company_id)
    if db.query(Company).filter(Company.cnpj == body.cnpj, Company.id != c.id).first():
        raise HTTPException(409, "CNPJ já cadastrado")
    for k, v in body.model_dump(exclude={"gestor_nome", "gestor_email"}).items():
        setattr(c, k, v)
    log_activity(db, "Empresas", f"Dados da empresa {c.fantasia} atualizados", user.name, c)
    db.commit()
    return company_out(c)


@router.patch("/companies/{company_id}/status")
def set_company_status(company_id: int, body: CompanyStatusIn, user: User = Admin, db: Session = Depends(get_db)):
    c = _get_company(db, company_id)
    c.active = body.active
    log_activity(db, "Empresas", f"Empresa {c.fantasia} {'reativada' if body.active else 'desativada'}", user.name, c)
    db.commit()
    return company_out(c)


@router.post("/companies/{company_id}/doctors", status_code=201)
def link_doctor(company_id: int, body: LinkDoctorIn, user: User = Admin, db: Session = Depends(get_db)):
    c = _get_company(db, company_id)
    doctor = db.get(Doctor, body.doctor_id)
    if doctor is None:
        raise HTTPException(404, "Médico não encontrado")
    if db.query(CompanyDoctor).filter_by(company_id=c.id, doctor_id=doctor.id).first():
        raise HTTPException(409, "Médico já vinculado")
    if body.coordenador:  # só um coordenador do PCMSO por empresa
        db.query(CompanyDoctor).filter_by(company_id=c.id).update({"coordenador": False})
    db.add(CompanyDoctor(company_id=c.id, doctor_id=doctor.id, coordenador=body.coordenador))
    log_activity(db, "Empresas", f"{doctor.user.name} vinculado à empresa {c.fantasia}", user.name, c)
    db.commit()
    return {"ok": True}


@router.post("/companies/{company_id}/users", status_code=201)
def invite_company_user(company_id: int, body: InviteUserIn, user: User = Admin, db: Session = Depends(get_db)):
    c = _get_company(db, company_id)
    _, extra = _create_user(db, body.name, body.email, Role.company, company_id=c.id, company_role=body.company_role)
    log_activity(db, "Auth", f"Usuário {body.email} convidado para o portal da {c.fantasia}", user.name, c)
    db.commit()
    return {"ok": True, **extra}


# ================================================================ Usuários (qualquer perfil com senha)
def _get_user(db: Session, user_id: int) -> User:
    u = db.get(User, user_id)
    if u is None or u.role == Role.employee:
        raise HTTPException(404, "Usuário não encontrado")
    return u


@router.post("/users/{user_id}/resend-invite")
def resend_invite(user_id: int, user: User = Admin, db: Session = Depends(get_db)):
    """Gera uma nova senha provisória e reenvia o convite (serve também para quem perdeu a senha)."""
    target = _get_user(db, user_id)
    if target.id == user.id:
        raise HTTPException(400, "Para a sua própria conta, use \"Trocar senha\" ou \"Esqueci minha senha\".")
    password = _temp_password()
    set_password(target, password)
    try:
        sent = send_invite(target.email, target.name, target.role.value, password)
    except MailError as e:
        raise HTTPException(502, f"Não foi possível enviar o convite para {target.email}: {e}. Nada foi alterado.")
    if not sent:
        print(f"[TeleConsult] Convite reenviado para {target.email} — senha provisória: {password}")
    log_activity(db, "Auth", f"Convite reenviado (nova senha provisória) para {target.email}", user.name, target.company)
    db.commit()
    response: dict = {"ok": True, "email_sent": sent}
    if settings.dev_mode:
        response["temp_password"] = password
    return response


@router.put("/users/{user_id}/email")
def change_user_email(user_id: int, body: ChangeEmailIn, user: User = Admin, db: Session = Depends(get_db)):
    target = _get_user(db, user_id)
    if db.query(User).filter(User.email == body.email, User.id != target.id).first():
        raise HTTPException(409, f"Já existe um usuário com o email {body.email}")
    old, target.email = target.email, body.email
    log_activity(db, "Auth", f"Email de login alterado de {old} para {body.email}", user.name, target.company)
    db.commit()
    return {"ok": True, "email": target.email}


def _company_user(db: Session, user_id: int) -> User:
    target = _get_user(db, user_id)
    if target.role != Role.company:
        raise HTTPException(400, "Esta ação vale só para usuários do Portal da Empresa")
    return target


@router.patch("/users/{user_id}/status")
def set_user_status(user_id: int, body: UserStatusIn, user: User = Admin, db: Session = Depends(get_db)):
    """Remove (ou devolve) o acesso de um usuário do Portal da Empresa. O cadastro fica, para o histórico."""
    target = _company_user(db, user_id)
    if not body.active and target.company_role == "Admin":
        others = db.query(User).filter(User.company_id == target.company_id, User.role == Role.company,
                                       User.company_role == "Admin", User.is_active.is_(True), User.id != target.id).count()
        if others == 0:
            raise HTTPException(409, "Este é o único Admin ativo da empresa. Promova outro usuário a Admin antes.")
    target.is_active = body.active
    log_activity(db, "Auth", f"Acesso de {target.email} ao portal da empresa {'reativado' if body.active else 'removido'}",
                 user.name, target.company)
    db.commit()
    return {"ok": True, "active": target.is_active}


@router.put("/users/{user_id}/company-role")
def set_company_role(user_id: int, body: CompanyRoleIn, user: User = Admin, db: Session = Depends(get_db)):
    target = _company_user(db, user_id)
    if target.company_role == "Admin" and body.company_role != "Admin" and target.is_active:
        others = db.query(User).filter(User.company_id == target.company_id, User.role == Role.company,
                                       User.company_role == "Admin", User.is_active.is_(True), User.id != target.id).count()
        if others == 0:
            raise HTTPException(409, "Este é o único Admin ativo da empresa. Promova outro usuário a Admin antes.")
    old, target.company_role = target.company_role, body.company_role
    log_activity(db, "Auth", f"Perfil de {target.email} alterado de {old or 'Operador'} para {body.company_role}",
                 user.name, target.company)
    db.commit()
    return {"ok": True, "role": target.company_role}


# ================================================================ Médicos
def _doctor_counts(db: Session) -> dict[int, int]:
    rows = (db.query(Consultation.doctor_id, func.count()).filter(Consultation.status.in_(DONE))
            .group_by(Consultation.doctor_id).all())
    return dict(rows)


@router.get("/doctors")
def list_doctors(q: str = "", _: User = Admin, db: Session = Depends(get_db)):
    counts = _doctor_counts(db)
    doctors = db.query(Doctor).join(User).order_by(User.name).all()
    if q:
        doctors = [d for d in doctors if q.lower() in d.user.name.lower() or q in d.crm]
    return [doctor_out(d, counts.get(d.id, 0)) for d in doctors]


def _set_horarios(db: Session, doctor: Doctor, h: HorariosIn) -> None:
    """Substitui a disponibilidade semanal do médico (a mesma tela Minha Agenda) por um horário único."""
    try:
        start, end = time.fromisoformat(h.start), time.fromisoformat(h.end)
    except ValueError:
        raise HTTPException(422, "Horário inválido")
    if start >= end:
        raise HTTPException(422, "O início do horário deve ser antes do fim")
    if any(d not in range(7) for d in h.days):
        raise HTTPException(422, "Dia da semana inválido")
    db.query(DoctorAvailability).filter(DoctorAvailability.doctor_id == doctor.id).delete()
    for day in sorted(set(h.days)):
        db.add(DoctorAvailability(doctor_id=doctor.id, weekday=day, start=start, end=end))


@router.post("/doctors", status_code=201)
def create_doctor(body: DoctorIn, user: User = Admin, db: Session = Depends(get_db)):
    u, extra = _create_user(db, body.name, body.email, Role.doctor)
    doctor = Doctor(user_id=u.id, crm=body.crm.strip(), uf=body.uf.upper(),
                    especialidade=body.especialidade or "Medicina do Trabalho", telefone=body.telefone)
    db.add(doctor)
    db.flush()
    if body.horarios:
        _set_horarios(db, doctor, body.horarios)
    log_activity(db, "Auth", f"Médico {u.name} cadastrado", user.name)
    db.commit()
    return {**doctor_out(doctor), **extra}


def _get_doctor(db: Session, doctor_id: int) -> Doctor:
    d = db.get(Doctor, doctor_id)
    if d is None:
        raise HTTPException(404, "Médico não encontrado")
    return d


@router.put("/doctors/{doctor_id}")
def update_doctor(doctor_id: int, body: DoctorIn, user: User = Admin, db: Session = Depends(get_db)):
    d = _get_doctor(db, doctor_id)
    email = body.email.strip().lower()
    if db.query(User).filter(User.email == email, User.id != d.user_id).first():
        raise HTTPException(409, "Email já utilizado")
    d.user.name, d.user.email = body.name.strip(), email
    d.crm, d.uf, d.telefone = body.crm.strip(), body.uf.upper(), body.telefone
    if body.especialidade:
        d.especialidade = body.especialidade
    if body.horarios:
        _set_horarios(db, d, body.horarios)
        log_activity(db, "Consultas", f"Horários de {d.user.name} alterados pelo admin", user.name)
    db.commit()
    db.refresh(d)
    return doctor_out(d, _doctor_counts(db).get(d.id, 0))


@router.patch("/doctors/{doctor_id}/status")
def set_doctor_status(doctor_id: int, body: DoctorStatusIn, user: User = Admin, db: Session = Depends(get_db)):
    d = _get_doctor(db, doctor_id)
    d.user.is_active = body.active
    log_activity(db, "Auth", f"Médico {d.user.name} {'reativado' if body.active else 'desativado'}", user.name)
    db.commit()
    return doctor_out(d, _doctor_counts(db).get(d.id, 0))


# ================================================================ Funcionários
@router.get("/employees")
def list_employees(q: str = "", company_id: str = "", status: str = "", _: User = Admin,
                   db: Session = Depends(get_db)):
    # Os filtros chegam como texto e podem vir vazios ("?company_id=&status=") quando nada foi escolhido.
    query = db.query(Employee)
    if company_id.strip():
        if not company_id.strip().isdigit():
            raise HTTPException(400, "Empresa inválida")
        query = query.filter(Employee.company_id == int(company_id))
    if status:
        if status not in {s.value for s in EmployeeStatus}:
            raise HTTPException(400, "Status inválido")
        query = query.filter(Employee.status == EmployeeStatus(status))
    if q:
        query = query.filter((Employee.name.ilike(f"%{q}%")) | (Employee.cpf.ilike(f"%{q}%")))
    return [employee_out(e) for e in query.order_by(Employee.name).all()]


def employee_detail_data(db: Session, e: Employee) -> dict:
    history = sorted((c for c in e.consultations if c.status in DONE), key=lambda c: c.scheduled_at, reverse=True)
    return {
        "employee": employee_out(e),
        "history": [{"id": c.id, "date": c.scheduled_at.strftime("%d/%m/%Y · %H:%M"), "type": c.tipo.value,
                     "result": c.resultado.value if c.resultado else "—",
                     "doctor": f"{c.doctor.user.name} · {c.company.fantasia}",
                     "duration": consultation_out(c)["duracao"], "aso": c.aso is not None,
                     "aso_id": c.aso.id if c.aso else None, "restrictions": c.restricoes} for c in history],
        "exams": employee_exams(e),
        "esocial": esocial_profile(e),
    }


@router.get("/employees/{employee_id}")
def employee_detail(employee_id: int, _: User = Admin, db: Session = Depends(get_db)):
    e = db.get(Employee, employee_id)
    if e is None:
        raise HTTPException(404, "Funcionário não encontrado")
    return employee_detail_data(db, e)


@router.put("/employees/{employee_id}")
def admin_update_employee(employee_id: int, body: EmployeeUpdate, user: User = Admin, db: Session = Depends(get_db)):
    e = db.get(Employee, employee_id)
    if e is None:
        raise HTTPException(404, "Funcionário não encontrado")
    update_employee(db, e, body)
    log_activity(db, "Funcionários", f"Dados de {e.name} atualizados", user.name, e.company)
    db.commit()
    return employee_out(e)


@router.post("/employees/{employee_id}/dismiss")
def admin_dismiss_employee(employee_id: int, user: User = Admin, db: Session = Depends(get_db)):
    e = db.get(Employee, employee_id)
    if e is None:
        raise HTTPException(404, "Funcionário não encontrado")
    e.status = EmployeeStatus.desligado
    log_activity(db, "Funcionários", f"Funcionário {e.name} desligado", user.name, e.company)
    db.commit()
    return employee_out(e)


# ---------------------------------------------------------------- Exames complementares
def _get_exam(db: Session, exam_id: int) -> ComplementaryExam:
    x = db.get(ComplementaryExam, exam_id)
    if x is None:
        raise HTTPException(404, "Exame não encontrado")
    return x


@router.get("/employees/{employee_id}/exams")
def admin_list_exams(employee_id: int, _: User = Admin, db: Session = Depends(get_db)):
    e = db.get(Employee, employee_id)
    if e is None:
        raise HTTPException(404, "Funcionário não encontrado")
    return employee_exams(e)


@router.post("/employees/{employee_id}/exams", status_code=201)
def admin_add_exam(employee_id: int, body: ExamIn, user: User = Admin, db: Session = Depends(get_db)):
    e = db.get(Employee, employee_id)
    if e is None:
        raise HTTPException(404, "Funcionário não encontrado")
    x = ComplementaryExam(employee_id=e.id)
    apply_exam(x, body)
    db.add(x)
    log_activity(db, "Funcionários", f"Exame complementar {x.name} registrado para {e.name}", user.name, e.company)
    db.commit()
    return exam_out(x)


@router.put("/exams/{exam_id}")
def admin_edit_exam(exam_id: int, body: ExamIn, _: User = Admin, db: Session = Depends(get_db)):
    x = _get_exam(db, exam_id)
    apply_exam(x, body)
    db.commit()
    return exam_out(x)


@router.delete("/exams/{exam_id}")
def admin_delete_exam(exam_id: int, user: User = Admin, db: Session = Depends(get_db)):
    x = _get_exam(db, exam_id)
    e = db.get(Employee, x.employee_id)
    log_activity(db, "Funcionários", f"Exame complementar {x.name} de {e.name} excluído", user.name, e.company)
    db.delete(x)
    db.commit()
    return {"ok": True}


# ================================================================ Consultas
@router.get("/consultations")
def list_consultations(q: str = "", _: User = Admin, db: Session = Depends(get_db)):
    items = db.query(Consultation).order_by(Consultation.scheduled_at.desc()).limit(500).all()
    data = [consultation_out(c) for c in items]
    if q:
        ql = q.lower()
        data = [c for c in data if ql in c["func"].lower() or ql in c["medico"].lower() or ql in c["empresa"].lower()]
    return data


# ================================================================ Relatórios
PERIODS = {"7 dias": 7, "30 dias": 30, "90 dias": 90}


@router.get("/reports")
def reports(period: str = "30 dias", start: str | None = None, end: str | None = None, _: User = Admin,
            db: Session = Depends(get_db)):
    today = date.today()
    if period == "Este ano":
        d0, d1 = date(today.year, 1, 1), today
    elif period == "Personalizado" and start and end:
        d0, d1 = date.fromisoformat(start), date.fromisoformat(end)
    else:
        d0, d1 = today - timedelta(days=PERIODS.get(period, 30)), today
    items = db.query(Consultation).filter(Consultation.scheduled_at >= datetime.combine(d0, time.min),
                                          Consultation.scheduled_at < datetime.combine(d1 + timedelta(days=1), time.min)).all()
    done = [c for c in items if c.status in DONE]

    # 1) consultas por período (agrupa por semana se o período for longo)
    span = (d1 - d0).days

    def bucket(d: datetime) -> str:
        if span <= 14:
            return d.strftime("%d/%m")            # por dia
        if span <= 100:
            return f"Sem {d.isocalendar()[1]}"    # por semana
        return d.strftime("%m/%Y")                # por mês

    buckets: Counter = Counter()
    first_seen: dict[str, datetime] = {}
    for c in items:
        key = bucket(c.scheduled_at)
        buckets[key] += 1
        first_seen[key] = min(first_seen.get(key, c.scheduled_at), c.scheduled_at)
    ordered = sorted(buckets.items(), key=lambda kv: first_seen[kv[0]])
    # 2) por tipo de exame
    colors = {"Admissional": "var(--primary)", "Periódico": "var(--info)", "Retorno": "var(--warning)",
              "Mudança": "var(--admin-purple)", "Demissional": "var(--text-muted)"}
    by_type = Counter(c.tipo.value for c in items)
    # 3) resultados por mês (percentuais)
    per_month: dict[str, Counter] = defaultdict(Counter)
    for c in done:
        if c.resultado:
            per_month[c.scheduled_at.strftime("%m/%Y")][c.resultado.value] += 1
    results = []
    for m in sorted(per_month, key=lambda s: (s[3:], s[:2]))[-6:]:
        total = sum(per_month[m].values()) or 1
        results.append({"month": m, "apto": round(100 * per_month[m]["Apto"] / total),
                        "restricoes": round(100 * per_month[m]["Apto c/ Restrições"] / total),
                        "inapto": round(100 * per_month[m]["Inapto"] / total)})
    # 4) horários de pico: linhas = dias da semana, colunas = horas
    hours = list(range(8, 19))
    heat = [[0] * len(hours) for _ in range(6)]
    for c in items:
        if c.scheduled_at.weekday() < 6 and c.scheduled_at.hour in hours:
            heat[c.scheduled_at.weekday()][hours.index(c.scheduled_at.hour)] += 1
    # 5) resumo por empresa
    price = float(db.get(Setting, "price_per_exam").value if db.get(Setting, "price_per_exam") else 150)
    summary = []
    for comp in db.query(Company).order_by(Company.fantasia):
        cs = [c for c in items if c.company_id == comp.id]
        overdue = sum(1 for e in comp.employees if employee_out(e)["periodico"] == "Vencido")
        n_done = sum(1 for c in cs if c.status in DONE)
        summary.append({"name": comp.fantasia, "exames": n_done,
                        "pendentes": sum(1 for c in cs if c.status == ConsultationStatus.aso_pendente),
                        "vencidos": overdue, "asos": sum(1 for c in cs if c.aso is not None),
                        "valor_num": n_done * price})
    total = {k: sum(r[k] for r in summary) for k in ("exames", "pendentes", "vencidos", "asos", "valor_num")}
    brl = lambda v: f"R$ {v:,.0f}".replace(",", ".")  # noqa: E731
    for r in summary:
        r["valor"] = brl(r.pop("valor_num"))
    total["valor"] = brl(total.pop("valor_num"))
    return {
        "range": {"start": d0.isoformat(), "end": d1.isoformat()},
        "per_period": [{"name": k, "value": v} for k, v in ordered],
        "by_type": [{"name": k, "value": by_type[k], "color": colors[k]} for k in colors if by_type[k]],
        "results": results,
        "heatmap": {"days": ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"], "hours": [f"{h}h" for h in hours], "data": heat},
        "companies": summary, "total": total,
    }


# ================================================================ Log de atividades
@router.get("/activity")
def activity(type: str = "Todos", q: str = "", _: User = Admin, db: Session = Depends(get_db)):
    query = db.query(ActivityLog)
    if type != "Todos":
        query = query.filter(ActivityLog.type == type)
    if q:
        query = query.filter(ActivityLog.description.ilike(f"%{q}%"))
    groups: dict[str, list] = {}
    today = date.today()
    for a in query.order_by(ActivityLog.created_at.desc()).limit(300):
        d = a.created_at.date()
        label = "Hoje" if d == today else "Ontem" if d == today - timedelta(days=1) else fmt_date(d)
        groups.setdefault(label, []).append({"time": a.created_at.strftime("%H:%M"), "type": a.type,
                                             "desc": a.description, "user": a.user_name, "empresa": a.company_name})
    return [{"date": k, "entries": v} for k, v in groups.items()]


# ================================================================ Configurações
@router.get("/settings")
def get_settings(_: User = Admin, db: Session = Depends(get_db)):
    values = dict(DEFAULT_SETTINGS)
    values.update({s.key: s.value for s in db.query(Setting)})
    admins = db.query(User).filter(User.role == Role.admin).order_by(User.id).all()
    return {
        "values": values,
        "admins": [{"n": a.name, "e": a.email, "a": fmt_datetime(a.last_login) if a.last_login else "Nunca"} for a in admins],
        "risks": [{"id": r.id, "n": r.name, "t": r.tipo, "c": r.codigo_esocial or "—", "ex": r.exames or "—", "v": r.color}
                  for r in db.query(Risk).order_by(Risk.name)],
    }


@router.put("/settings")
def save_settings(body: SettingsIn, user: User = Admin, db: Session = Depends(get_db)):
    for key, value in body.values.items():
        if key not in DEFAULT_SETTINGS:
            continue
        s = db.get(Setting, key)
        if s:
            s.value = str(value)
        else:
            db.add(Setting(key=key, value=str(value)))
    log_activity(db, "Auth", "Configurações da plataforma atualizadas", user.name)
    db.commit()
    return {"ok": True}


@router.post("/admins", status_code=201)
def invite_admin(body: InviteUserIn, user: User = Admin, db: Session = Depends(get_db)):
    name = body.name or body.email.split("@")[0]
    _, extra = _create_user(db, name, body.email, Role.admin)
    log_activity(db, "Auth", f"Administrador {body.email} convidado", user.name)
    db.commit()
    return {"ok": True, **extra}


def _apply_risk(r: Risk, body: RiskIn) -> None:
    r.name, r.tipo = body.name.strip(), body.tipo
    r.codigo_esocial = (body.codigo_esocial or "").strip() or None
    r.exames = (body.exames or "").strip() or None
    r.color = RISK_COLORS.get(body.tipo, "gray")


@router.post("/risks", status_code=201)
def create_risk(body: RiskIn, user: User = Admin, db: Session = Depends(get_db)):
    if db.query(Risk).filter(Risk.name == body.name.strip()).first():
        raise HTTPException(409, "Risco já cadastrado")
    r = Risk()
    _apply_risk(r, body)
    db.add(r)
    log_activity(db, "Auth", f"Risco ocupacional {r.name} cadastrado", user.name)
    db.commit()
    return {"id": r.id}


def _risk_usage(db: Session, risk_id: int) -> int:
    return db.query(position_risks).filter(position_risks.c.risk_id == risk_id).count()


@router.put("/risks/{risk_id}")
def update_risk(risk_id: int, body: RiskIn, user: User = Admin, db: Session = Depends(get_db)):
    r = db.get(Risk, risk_id)
    if r is None:
        raise HTTPException(404, "Risco não encontrado")
    if db.query(Risk).filter(Risk.name == body.name.strip(), Risk.id != r.id).first():
        raise HTTPException(409, "Já existe um risco com esse nome")
    _apply_risk(r, body)
    log_activity(db, "Auth", f"Risco ocupacional {r.name} atualizado", user.name)
    db.commit()
    return {"ok": True}


@router.delete("/risks/{risk_id}")
def delete_risk(risk_id: int, user: User = Admin, db: Session = Depends(get_db)):
    r = db.get(Risk, risk_id)
    if r is None:
        raise HTTPException(404, "Risco não encontrado")
    used = _risk_usage(db, r.id)
    if used:
        raise HTTPException(409, f"O risco {r.name} está vinculado a {used} cargo(s). As empresas precisam "
                                 "desvinculá-lo (Departamentos → Editar Riscos) antes da exclusão.")
    log_activity(db, "Auth", f"Risco ocupacional {r.name} excluído", user.name)
    db.delete(r)
    db.commit()
    return {"ok": True}


@router.get("/doctors-options")
def doctor_options(_: User = Admin, db: Session = Depends(get_db)):
    return [{"id": d.id, "name": d.user.name, "crm": d.crm_label} for d in db.query(Doctor).all() if d.user.is_active]
