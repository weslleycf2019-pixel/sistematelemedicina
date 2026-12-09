"""
ETAPA 9 — Portal da Empresa (/api/company/...).

Usado pelo RH. Tudo aqui é filtrado pela empresa do usuário logado
(`user.company_id`), então uma empresa nunca enxerga dados de outra.
"""
import io
import zipfile
from collections import Counter
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from openpyxl import Workbook
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_company_user
from ..models import (
    Aso, Cat, CompanyDoctor, ComplementaryExam, Consultation, ConsultationStatus, Department, Doctor, Employee,
    EmployeeStatus, Position, Risk, SstDocument, User,
)
from ..schemas import (
    CancelIn, DepartmentIn, EmployeeIn, EmployeeUpdate, ExamIn, PositionIn, PositionRisksIn, PositionUpdate,
    RescheduleIn, ScheduleIn,
)
from ..services.employees import (
    create_employee, read_spreadsheet, template_xlsx, update_employee, validate_rows,
)
from ..services.esocial import EsocialError, build_s2220
from ..services.esocial import filename as esocial_filename
from ..services.events import log_activity, notify_admins, notify_user
from ..services.exams import apply_exam, employee_exams, exam_out
from ..services.scheduling import (
    cancel_consultation, create_consultation, day_slots, notify_employee_cancelled, notify_employee_scheduled,
    reschedule_consultation, when_label,
)
from ..services.serializers import DONE, company_out, consultation_out, employee_out
from ..services.sst import CatIn, apply_cat, cat_out, sst_out
from ..services.utils import MESES_CAP, fmt_date, fmt_datetime, time_ago
from .admin import employee_detail_data

router = APIRouter(prefix="/api/company", tags=["Portal da Empresa"])
RH = Depends(get_company_user)
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _employee(db: Session, user: User, employee_id: int) -> Employee:
    e = db.get(Employee, employee_id)
    if e is None or e.company_id != user.company_id:  # isolamento entre empresas
        raise HTTPException(404, "Funcionário não encontrado")
    return e


def _company_employees(db: Session, user: User) -> list[Employee]:
    return db.query(Employee).filter(Employee.company_id == user.company_id).order_by(Employee.name).all()


# ================================================================ Dashboard
@router.get("/dashboard")
def dashboard(user: User = RH, db: Session = Depends(get_db)):
    employees = [employee_out(e) for e in _company_employees(db, user)]
    active = [e for e in employees if e["status"] != "Desligado"]
    today = datetime.combine(date.today(), time.min)
    upcoming = db.query(Consultation).filter(
        Consultation.company_id == user.company_id, Consultation.status == ConsultationStatus.agendada,
        Consultation.scheduled_at >= datetime.now()).all()
    today_list = (db.query(Consultation).filter(
        Consultation.company_id == user.company_id, Consultation.scheduled_at >= today,
        Consultation.scheduled_at < today + timedelta(days=1)).order_by(Consultation.scheduled_at).all())
    em_dia = sum(1 for e in active if e["periodico"] == "Em dia")
    pend = [e for e in active if e["periodico"] != "Em dia"]
    pend.sort(key=lambda e: (e["periodico"] != "Vencido", e["proximo"]))
    return {
        "stats": {
            "funcionarios": len(active), "agendados": len(upcoming),
            "hoje": sum(1 for c in today_list if c.status == ConsultationStatus.agendada),
            "em_dia_pct": round(100 * em_dia / len(active)) if active else 0,
            "asos_mes": db.query(Aso).join(Consultation).filter(
                Consultation.company_id == user.company_id,
                Aso.issued_at >= datetime.combine(date.today().replace(day=1), time.min)).count(),
        },
        "alerts": {"vencidos": sum(1 for e in active if e["periodico"] in ("Vencido", "Sem exame")),
                   "vencendo": sum(1 for e in active if e["periodico"].startswith("Vence"))},
        "hoje": [consultation_out(c) for c in today_list],
        "pendencias": pend[:5], "pendencias_total": len(pend),
    }


# ================================================================ Funcionários
@router.get("/employees")
def list_employees(q: str = "", user: User = RH, db: Session = Depends(get_db)):
    data = [employee_out(e) for e in _company_employees(db, user)]
    if q:
        ql = q.lower()
        data = [e for e in data if ql in e["name"].lower() or q in e["cpf"]]
    return data


@router.post("/employees", status_code=201)
def new_employee(body: EmployeeIn, user: User = RH, db: Session = Depends(get_db)):
    e = create_employee(db, user.company_id, body)
    log_activity(db, "Funcionários", f"Funcionário {e.name} cadastrado", user.name, user.company)
    db.commit()
    return employee_out(e)


@router.get("/employees/export")
def export_employees(user: User = RH, db: Session = Depends(get_db)):
    wb = Workbook()
    ws = wb.active
    ws.append(["Nome", "CPF", "Departamento", "Cargo", "Status", "Último Exame", "Periódico", "Email", "Telefone"])
    for e in map(employee_out, _company_employees(db, user)):
        ws.append([e["name"], e["cpf"], e["dept"], e["cargo"], e["status"], e["ultimo"], e["periodico"],
                   e["email"], e["telefone"]])
    buf = io.BytesIO()
    wb.save(buf)
    return Response(buf.getvalue(), media_type=XLSX,
                    headers={"Content-Disposition": 'attachment; filename="funcionarios.xlsx"'})


@router.get("/employees/import/template")
def import_template(_: User = RH):
    return Response(template_xlsx(), media_type=XLSX,
                    headers={"Content-Disposition": 'attachment; filename="template_funcionarios.xlsx"'})


@router.post("/employees/import/preview")
async def import_preview(file: UploadFile = File(...), user: User = RH, db: Session = Depends(get_db)):
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(413, "Arquivo maior que 5MB")
    if not (file.filename or "").lower().endswith((".csv", ".xlsx")):
        raise HTTPException(400, "Envie um arquivo XLSX ou CSV")
    try:
        rows = read_spreadsheet(file.filename or "", content)
    except Exception:
        raise HTTPException(400, "Não foi possível ler a planilha")
    return validate_rows(db, user.company_id, rows)


class ImportConfirm(BaseModel):
    rows: list[dict]


@router.post("/employees/import/confirm")
def import_confirm(body: ImportConfirm, user: User = RH, db: Session = Depends(get_db)):
    # Revalida no servidor: nunca confiamos cegamente no que veio do navegador.
    checked = validate_rows(db, user.company_id, [{
        "Nome": r.get("nome"), "CPF": r.get("cpf"), "Data Nascimento": r.get("nascimento"), "Sexo": r.get("sexo"),
        "Email": r.get("email"), "Telefone": r.get("telefone"), "Departamento": r.get("dept"),
        "Cargo": r.get("cargo"), "Data Admissão": r.get("admissao"),
        "Matrícula eSocial": r.get("matricula")} for r in body.rows])
    created = 0
    for r in checked:
        if not r["valid"]:
            continue
        create_employee(db, user.company_id, EmployeeIn(
            nome=r["nome"], cpf=r["cpf"], nascimento=r["nascimento"] or None, sexo=r["sexo"] or None,
            email=r["email"] or None, telefone=r["telefone"] or None, position_id=r["position_id"],
            admissao=r["admissao"] or None, matricula=r["matricula"] or None))
        created += 1
    log_activity(db, "Funcionários", f"Empresa {user.company.fantasia} cadastrou {created} funcionários via importação",
                 user.name, user.company)
    notify_user(db, user.id, f"Importação de planilha finalizada: {created} funcionários")
    notify_admins(db, f"Empresa {user.company.fantasia} importou {created} funcionários")
    db.commit()
    return {"created": created, "errors": [r for r in checked if not r["valid"]]}


@router.get("/employees/{employee_id}")
def get_employee(employee_id: int, user: User = RH, db: Session = Depends(get_db)):
    return employee_detail_data(db, _employee(db, user, employee_id))


@router.put("/employees/{employee_id}")
def edit_employee(employee_id: int, body: EmployeeUpdate, user: User = RH, db: Session = Depends(get_db)):
    e = _employee(db, user, employee_id)
    update_employee(db, e, body)
    log_activity(db, "Funcionários", f"Dados de {e.name} atualizados", user.name, user.company)
    db.commit()
    return employee_out(e)


@router.post("/employees/{employee_id}/dismiss")
def dismiss_employee(employee_id: int, user: User = RH, db: Session = Depends(get_db)):
    e = _employee(db, user, employee_id)
    e.status = EmployeeStatus.desligado
    log_activity(db, "Funcionários", f"Funcionário {e.name} desligado", user.name, user.company)
    db.commit()
    return employee_out(e)


# ================================================================ Exames complementares
def _exam(db: Session, user: User, exam_id: int) -> ComplementaryExam:
    x = db.get(ComplementaryExam, exam_id)
    if x is None or db.get(Employee, x.employee_id).company_id != user.company_id:
        raise HTTPException(404, "Exame não encontrado")
    return x


@router.get("/employees/{employee_id}/exams")
def list_exams(employee_id: int, user: User = RH, db: Session = Depends(get_db)):
    return employee_exams(_employee(db, user, employee_id))


@router.post("/employees/{employee_id}/exams", status_code=201)
def add_exam(employee_id: int, body: ExamIn, user: User = RH, db: Session = Depends(get_db)):
    e = _employee(db, user, employee_id)
    x = ComplementaryExam(employee_id=e.id)
    apply_exam(x, body)
    db.add(x)
    log_activity(db, "Funcionários", f"Exame complementar {x.name} registrado para {e.name}", user.name, user.company)
    db.commit()
    return exam_out(x)


@router.put("/exams/{exam_id}")
def edit_exam(exam_id: int, body: ExamIn, user: User = RH, db: Session = Depends(get_db)):
    x = _exam(db, user, exam_id)
    apply_exam(x, body)
    db.commit()
    return exam_out(x)


@router.delete("/exams/{exam_id}")
def delete_exam(exam_id: int, user: User = RH, db: Session = Depends(get_db)):
    x = _exam(db, user, exam_id)
    e = db.get(Employee, x.employee_id)
    log_activity(db, "Funcionários", f"Exame complementar {x.name} de {e.name} excluído", user.name, user.company)
    db.delete(x)
    db.commit()
    return {"ok": True}


# ================================================================ Departamentos e cargos
def _department(db: Session, user: User, dept_id: int) -> Department:
    d = db.get(Department, dept_id)
    if d is None or d.company_id != user.company_id:
        raise HTTPException(404, "Departamento não encontrado")
    return d


def _position(db: Session, user: User, position_id: int) -> Position:
    p = db.get(Position, position_id)
    if p is None or p.department.company_id != user.company_id:
        raise HTTPException(404, "Cargo não encontrado")
    return p


def _block_if_employees(employees: list[Employee], what: str) -> None:
    """Não apaga cargo/departamento com funcionários: o cargo aparece no ASO e no histórico deles."""
    if employees:
        ex = ", ".join(e.name for e in employees[:3]) + (f" e mais {len(employees) - 3}" if len(employees) > 3 else "")
        raise HTTPException(409, f"Não é possível excluir {what}: {len(employees)} funcionário(s) vinculado(s) "
                                 f"({ex}), incluindo desligados. Mude o cargo deles antes.")
@router.get("/departments")
def departments(user: User = RH, db: Session = Depends(get_db)):
    out = []
    for d in db.query(Department).filter(Department.company_id == user.company_id).order_by(Department.name):
        positions = [{"id": p.id, "cargo": p.name, "cbo": p.cbo or "—",
                      "employees": sum(1 for e in p.employees if e.status != EmployeeStatus.desligado),
                      "risks": [{"id": r.id, "name": r.name, "type": r.color} for r in p.risks]} for p in d.positions]
        out.append({"id": d.id, "name": d.name, "employees": sum(p["employees"] for p in positions),
                    "positions": positions})
    return out


@router.post("/departments", status_code=201)
def create_department(body: DepartmentIn, user: User = RH, db: Session = Depends(get_db)):
    if db.query(Department).filter_by(company_id=user.company_id, name=body.name.strip()).first():
        raise HTTPException(409, "Departamento já existe")
    d = Department(company_id=user.company_id, name=body.name.strip())
    db.add(d)
    db.commit()
    return {"id": d.id}


@router.put("/departments/{dept_id}")
def rename_department(dept_id: int, body: DepartmentIn, user: User = RH, db: Session = Depends(get_db)):
    d = _department(db, user, dept_id)
    name = body.name.strip()
    if db.query(Department).filter(Department.company_id == user.company_id, Department.name == name,
                                   Department.id != d.id).first():
        raise HTTPException(409, "Já existe um departamento com esse nome")
    old, d.name = d.name, name
    log_activity(db, "Funcionários", f"Departamento {old} renomeado para {name}", user.name, user.company)
    db.commit()
    return {"ok": True}


@router.delete("/departments/{dept_id}")
def delete_department(dept_id: int, user: User = RH, db: Session = Depends(get_db)):
    d = _department(db, user, dept_id)
    _block_if_employees([e for p in d.positions for e in p.employees], f"o departamento {d.name}")
    log_activity(db, "Funcionários", f"Departamento {d.name} excluído ({len(d.positions)} cargo(s))", user.name, user.company)
    db.delete(d)  # os cargos (vazios) vão junto
    db.commit()
    return {"ok": True}


@router.post("/departments/{dept_id}/positions", status_code=201)
def create_position(dept_id: int, body: PositionIn, user: User = RH, db: Session = Depends(get_db)):
    d = _department(db, user, dept_id)
    p = Position(department_id=d.id, name=body.name.strip(), cbo=(body.cbo or "").strip() or None)
    db.add(p)
    db.commit()
    return {"id": p.id}


@router.put("/positions/{position_id}")
def edit_position(position_id: int, body: PositionUpdate, user: User = RH, db: Session = Depends(get_db)):
    p = _position(db, user, position_id)
    if body.department_id is not None and body.department_id != p.department_id:
        p.department_id = _department(db, user, body.department_id).id
    p.name, p.cbo = body.name.strip(), (body.cbo or "").strip() or None
    log_activity(db, "Funcionários", f"Cargo {p.name} atualizado", user.name, user.company)
    db.commit()
    return {"ok": True}


@router.delete("/positions/{position_id}")
def delete_position(position_id: int, user: User = RH, db: Session = Depends(get_db)):
    p = _position(db, user, position_id)
    _block_if_employees(p.employees, f"o cargo {p.name}")
    log_activity(db, "Funcionários", f"Cargo {p.name} excluído", user.name, user.company)
    db.delete(p)
    db.commit()
    return {"ok": True}


@router.put("/positions/{position_id}/risks")
def set_position_risks(position_id: int, body: PositionRisksIn, user: User = RH, db: Session = Depends(get_db)):
    p = _position(db, user, position_id)
    p.risks = db.query(Risk).filter(Risk.id.in_(body.risk_ids)).all()
    db.commit()
    return {"ok": True}


@router.get("/risks")
def risks(_: User = RH, db: Session = Depends(get_db)):
    return [{"id": r.id, "name": r.name, "type": r.color} for r in db.query(Risk).order_by(Risk.id)]


# ================================================================ Agendamento
@router.get("/doctors")
def company_doctors(user: User = RH, db: Session = Depends(get_db)):
    links = db.query(CompanyDoctor).filter(CompanyDoctor.company_id == user.company_id).all()
    return [{"id": l.doctor.id, "name": l.doctor.user.name, "crm": l.doctor.crm_label, "coord": l.coordenador}
            for l in links if l.doctor.user.is_active]


@router.get("/slots")
def slots(doctor_id: int, day: str, user: User = RH, db: Session = Depends(get_db)):
    if not db.query(CompanyDoctor).filter_by(company_id=user.company_id, doctor_id=doctor_id).first():
        raise HTTPException(404, "Médico não vinculado")
    doctor = db.get(Doctor, doctor_id)
    d = date.fromisoformat(day)
    return {"date": d.isoformat(), "label": f"{d.day} de {MESES_CAP[d.month - 1].lower()}, {d.year}",
            "slots": day_slots(db, doctor, d)}


@router.post("/schedule", status_code=201)
def schedule(body: ScheduleIn, user: User = RH, db: Session = Depends(get_db)):
    employee = _employee(db, user, body.employee_id)
    doctor = db.get(Doctor, body.doctor_id)
    if doctor is None:
        raise HTTPException(404, "Médico não encontrado")
    when = datetime.combine(date.fromisoformat(body.date), time.fromisoformat(body.time))
    c = create_consultation(db, user.company, employee, doctor, body.tipo, when, body.notify_email, body.notify_sms)
    log_activity(db, "Consultas", f"Funcionário {employee.name} agendado para {c.tipo.value.lower()}",
                 user.name, user.company)
    notify_user(db, doctor.user_id, f"Nova consulta agendada: {employee.name} — {c.tipo.value}")
    db.commit()
    # A consulta já está marcada: se o envio falhar, o RH é avisado e pode enviar o link manualmente.
    return {**consultation_out(c, include_token=True), **notify_employee_scheduled(c)}


def _consultation(db: Session, user: User, cid: int) -> Consultation:
    c = db.get(Consultation, cid)
    if c is None or c.company_id != user.company_id:
        raise HTTPException(404, "Consulta não encontrada")
    return c


@router.post("/consultations/{cid}/cancel")
def cancel(cid: int, body: CancelIn, user: User = RH, db: Session = Depends(get_db)):
    c = _consultation(db, user, cid)
    reason = (body.reason or "").strip() or None
    cancel_consultation(c, reason)
    log_activity(db, "Consultas", f"Consulta de {c.employee.name} ({c.tipo.value}, {when_label(c)}) cancelada"
                 + (f": {reason}" if reason else ""), user.name, user.company)
    notify_user(db, c.doctor.user_id, f"Consulta cancelada: {c.employee.name} — {when_label(c)}")
    db.commit()
    notify_employee_cancelled(c, reason)
    return consultation_out(c)


@router.post("/consultations/{cid}/reschedule")
def reschedule(cid: int, body: RescheduleIn, user: User = RH, db: Session = Depends(get_db)):
    c = _consultation(db, user, cid)
    doctor = db.get(Doctor, body.doctor_id)
    if doctor is None:
        raise HTTPException(404, "Médico não encontrado")
    old_when, old_doctor = when_label(c), c.doctor
    when = datetime.combine(date.fromisoformat(body.date), time.fromisoformat(body.time))
    new = reschedule_consultation(db, c, doctor, when, body.notify_email, body.notify_sms)
    log_activity(db, "Consultas", f"Consulta de {c.employee.name} remarcada de {old_when} para {when_label(new)}",
                 user.name, user.company)
    if old_doctor.id != doctor.id:
        notify_user(db, old_doctor.user_id, f"Consulta cancelada (remarcada com outro médico): {c.employee.name} — {old_when}")
        notify_user(db, doctor.user_id, f"Nova consulta agendada: {c.employee.name} — {new.tipo.value} em {when_label(new)}")
    else:
        notify_user(db, doctor.user_id, f"Consulta remarcada: {c.employee.name} — de {old_when} para {when_label(new)}")
    db.commit()
    return {**consultation_out(new, include_token=True), **notify_employee_scheduled(new, rescheduled=True)}


# ================================================================ Consultas e ASOs
@router.get("/consultations")
def consultations(q: str = "", user: User = RH, db: Session = Depends(get_db)):
    items = (db.query(Consultation).filter(Consultation.company_id == user.company_id)
             .order_by(Consultation.scheduled_at.desc()).all())
    data = [consultation_out(c, include_token=True) for c in items]
    if q:
        ql = q.lower()
        data = [c for c in data if ql in c["func"].lower() or ql in c["medico"].lower()]
    return data


@router.get("/asos")
def asos(q: str = "", user: User = RH, db: Session = Depends(get_db)):
    items = (db.query(Aso).join(Consultation).filter(Consultation.company_id == user.company_id)
             .order_by(Aso.issued_at.desc()).all())
    data = [{"id": a.id, "func": a.consultation.employee.name, "cpf": a.consultation.employee.cpf,
             "tipo": a.consultation.tipo.value, "resultado": a.consultation.resultado.value if a.consultation.resultado else "—",
             "medico": a.consultation.doctor.user.name, "data": fmt_date(a.issued_at),
             "assinado": a.signed_at is not None, "esocial_sent": a.esocial_sent,
             "matricula": bool(a.consultation.employee.matricula)} for a in items]
    if q:
        data = [a for a in data if q.lower() in a["func"].lower() or q in a["cpf"]]
    return data


# ================================================================ eSocial (S-2220)
def _company_aso(db: Session, user: User, aso_id: int) -> Aso:
    aso = db.get(Aso, aso_id)
    if aso is None or aso.consultation.company_id != user.company_id:
        raise HTTPException(404, "ASO não encontrado")
    return aso


@router.get("/asos/{aso_id}/esocial")
def esocial_xml(aso_id: int, user: User = RH, db: Session = Depends(get_db)):
    aso = _company_aso(db, user, aso_id)
    try:
        xml = build_s2220(aso)
    except EsocialError as e:
        raise HTTPException(400, f"Não foi possível gerar o S-2220: {e}")
    return Response(xml, media_type="application/xml",
                    headers={"Content-Disposition": f'attachment; filename="{esocial_filename(aso)}"'})


@router.get("/esocial/pending.zip")
def esocial_pending_zip(user: User = RH, db: Session = Depends(get_db)):
    """Todos os S-2220 ainda não transmitidos, num ZIP (com um relatório dos que faltam dados)."""
    pending = (db.query(Aso).join(Consultation)
               .filter(Consultation.company_id == user.company_id, Aso.esocial_sent.is_(False)).all())
    if not pending:
        raise HTTPException(404, "Nenhum ASO pendente de envio ao eSocial")
    buf = io.BytesIO()
    errors = []
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for aso in pending:
            try:
                z.writestr(esocial_filename(aso), build_s2220(aso))
            except EsocialError as e:
                errors.append(f"ASO nº {aso.id:06d} ({aso.consultation.employee.name}): {e}")
        if errors:
            z.writestr("LEIA-ME_pendencias.txt", "Estes ASOs não foram incluídos:\n\n" + "\n".join(errors))
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="S-2220_pendentes_{date.today():%Y%m%d}.zip"'})


class EsocialSentIn(BaseModel):
    sent: bool


@router.post("/asos/{aso_id}/esocial-sent")
def esocial_mark_sent(aso_id: int, body: EsocialSentIn, user: User = RH, db: Session = Depends(get_db)):
    aso = _company_aso(db, user, aso_id)
    aso.esocial_sent = body.sent
    aso.esocial_sent_at = datetime.now() if body.sent else None
    if not body.sent:
        aso.esocial_receipt = None
    log_activity(db, "ASO", f"S-2220 do ASO nº {aso.id:06d} ({aso.consultation.employee.name}) marcado como "
                 f"{'transmitido' if body.sent else 'pendente'} no eSocial", user.name, user.company)
    db.commit()
    return {"ok": True, "esocial_sent": aso.esocial_sent}


# ================================================================ Relatórios
@router.get("/reports")
def reports(user: User = RH, db: Session = Depends(get_db)):
    employees = [employee_out(e) for e in _company_employees(db, user)]
    active = [e for e in employees if e["status"] != "Desligado"]
    month_start = datetime.combine(date.today().replace(day=1), time.min)
    done = db.query(Consultation).filter(Consultation.company_id == user.company_id,
                                         Consultation.status.in_(DONE)).all()
    # últimos 6 meses
    months: list[tuple[int, int]] = []
    y, m = date.today().year, date.today().month
    for _ in range(6):
        months.insert(0, (y, m))
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    count = Counter((c.scheduled_at.year, c.scheduled_at.month) for c in done)
    pend = [e for e in active if e["periodico"] != "Em dia"]
    status_map = lambda s: "Vencido" if s in ("Vencido", "Sem exame") else ("Urgente" if s.startswith("Vence") else "Em dia")  # noqa
    em_dia = sum(1 for e in active if e["periodico"] == "Em dia")
    return {
        "stats": {
            "realizados_mes": sum(1 for c in done if c.scheduled_at >= month_start),
            "pendentes": sum(1 for c in done if c.status == ConsultationStatus.aso_pendente),
            "vencidos": sum(1 for e in active if e["periodico"] in ("Vencido", "Sem exame")),
            "em_dia_pct": round(100 * em_dia / len(active)) if active else 0,
        },
        "per_month": [{"name": MESES_CAP[mm - 1], "value": count[(yy, mm)]} for yy, mm in months],
        "pendentes": [{"name": e["name"], "cargo": e["cargo"], "ultimo": e["ultimo_data"], "venc": e["proximo"],
                       "status": status_map(e["periodico"])} for e in pend],
    }


# ================================================================ Meu perfil
class ProfileIn(BaseModel):
    name: str


@router.get("/profile")
def profile(user: User = RH, db: Session = Depends(get_db)):
    return {"id": user.id, "name": user.name, "email": user.email, "company_role": user.company_role or "Operador",
            "company": user.company.razao, "fantasia": user.company.fantasia,
            "last_login": fmt_datetime(user.last_login) if user.last_login else "—",
            "created_at": fmt_date(user.created_at),
            "password_changed": fmt_datetime(user.password_changed_at) if user.password_changed_at else "Nunca"}


@router.put("/profile")
def update_profile(body: ProfileIn, user: User = RH, db: Session = Depends(get_db)):
    name = body.name.strip()
    if len(name) < 3:
        raise HTTPException(422, "Informe o nome completo")
    user.name = name[:160]
    db.commit()
    return profile(user, db)


# ================================================================ Ficha da empresa
@router.get("/company")
def company_sheet(user: User = RH, db: Session = Depends(get_db)):
    c = user.company
    employees = [employee_out(e) for e in c.employees]
    active = [e for e in employees if e["status"] != "Desligado"]
    docs = db.query(SstDocument).filter(SstDocument.company_id == c.id).order_by(SstDocument.created_at.desc()).all()
    return {
        "company": company_out(c),
        "stats": {"funcionarios": len(active), "departamentos": len(c.departments),
                  "em_dia": sum(1 for e in active if e["periodico"] == "Em dia"),
                  "vencidos": sum(1 for e in active if e["periodico"] in ("Vencido", "Sem exame"))},
        "doctors": [{"id": l.doctor.id, "name": l.doctor.user.name, "crm": l.doctor.crm_label, "esp": l.doctor.especialidade,
                     "coord": l.coordenador, "desde": fmt_date(l.since)} for l in c.doctor_links if l.doctor.user.is_active],
        "users": [{"id": u.id, "name": u.name, "email": u.email, "role": u.company_role or "Operador",
                   "active": u.is_active, "acesso": time_ago(u.last_login) if u.last_login else "Nunca acessou"}
                  for u in c.users],
        "documents": [sst_out(d) for d in docs],
    }


# ================================================================ CAT (S-2210)
def _cat(db: Session, user: User, cat_id: int) -> Cat:
    c = db.get(Cat, cat_id)
    if c is None or c.company_id != user.company_id:
        raise HTTPException(404, "CAT não encontrada")
    return c


@router.get("/cats")
def list_cats(user: User = RH, db: Session = Depends(get_db)):
    items = db.query(Cat).filter(Cat.company_id == user.company_id).order_by(Cat.data_acidente.desc()).all()
    return [cat_out(c) for c in items]


@router.get("/cats/{cat_id}")
def get_cat(cat_id: int, user: User = RH, db: Session = Depends(get_db)):
    return cat_out(_cat(db, user, cat_id), full=True)


@router.post("/cats", status_code=201)
def create_cat(body: CatIn, user: User = RH, db: Session = Depends(get_db)):
    e = _employee(db, user, body.employee_id)
    c = Cat(company_id=user.company_id, created_by=user.name)
    apply_cat(c, body)
    db.add(c)
    db.flush()
    log_activity(db, "CAT", f"CAT-{c.id:05d} registrada para {e.name} ({c.tipo_acidente.lower()})", user.name, user.company)
    notify_admins(db, f"Nova CAT de {user.company.fantasia}: {e.name} — transmitir o S-2210")
    db.commit()
    return cat_out(c, full=True)


@router.put("/cats/{cat_id}")
def edit_cat(cat_id: int, body: CatIn, user: User = RH, db: Session = Depends(get_db)):
    c = _cat(db, user, cat_id)
    if c.esocial_sent:
        raise HTTPException(409, "CAT já transmitida ao eSocial não pode ser alterada. Fale com a ConsultService.")
    _employee(db, user, body.employee_id)
    apply_cat(c, body)
    log_activity(db, "CAT", f"CAT-{c.id:05d} alterada", user.name, user.company)
    db.commit()
    return cat_out(c, full=True)


@router.delete("/cats/{cat_id}")
def delete_cat(cat_id: int, user: User = RH, db: Session = Depends(get_db)):
    c = _cat(db, user, cat_id)
    if c.esocial_sent:
        raise HTTPException(409, "CAT já transmitida ao eSocial não pode ser excluída.")
    log_activity(db, "CAT", f"CAT-{c.id:05d} de {c.employee.name} excluída", user.name, user.company)
    db.delete(c)
    db.commit()
    return {"ok": True}
