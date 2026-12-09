"""
Serializadores: convertem objetos do banco em dicionários JSON com
exatamente os campos (e textos) que as telas do front-end exibem.

Ex.: o banco guarda `scheduled_at = datetime(2026, 2, 25, 14, 30)` e a
tela mostra "25/02/2026 14:30" — essa conversão acontece aqui.
"""
from __future__ import annotations

import json

from ..models import (
    Company, Consultation, ConsultationStatus, Doctor, Employee, ExamType, Position,
)
from . import utils as u

DONE = {ConsultationStatus.aso_pendente, ConsultationStatus.aso_emitido}
WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]


# ------------------------------------------------------------------ Empresa
def company_out(c: Company) -> dict:
    active_employees = [e for e in c.employees if e.status.value != "Desligado"]
    return {
        "id": c.id, "name": c.razao, "razao": c.razao, "fantasia": c.fantasia, "cnpj": c.cnpj,
        "cnae": c.cnae or "—", "risco": c.risco, "endereco": c.endereco or "—", "cidade": c.cidade or "",
        "estado": c.estado or "", "telefone": c.telefone or "—", "email": c.email or "—",
        "status": "Ativa" if c.active else "Inativa",
        "funcionarios": len(active_employees), "medicos": len(c.doctor_links),
        "desde": f"{c.created_at.day:02d} {u.MESES[c.created_at.month - 1]} {c.created_at.year}" if c.created_at else "—",
    }


# ------------------------------------------------------------------ Médico
def availability_summary(d: Doctor) -> str:
    if not d.availability:
        return "—"
    days = sorted({a.weekday for a in d.availability})
    start = min(a.start for a in d.availability).strftime("%H:%M")
    end = max(a.end for a in d.availability).strftime("%H:%M")
    label = WEEKDAYS[days[0]] if len(days) == 1 else f"{WEEKDAYS[days[0]]}–{WEEKDAYS[days[-1]]}"
    return f"{label} {start}–{end}"


def agenda_simple(d: Doctor) -> dict:
    """Agenda no formato do campo Horários (dias + início/fim). uniform=False quando o médico montou
    blocos diferentes por dia em Minha Agenda (aí o formulário avisa que salvar substitui tudo)."""
    if not d.availability:
        return {"days": [], "start": "08:00", "end": "17:00", "uniform": True}
    days = sorted({a.weekday for a in d.availability})
    windows = {(a.start, a.end) for a in d.availability}
    uniform = len(windows) == 1 and len(d.availability) == len(days)
    return {"days": days, "start": min(a.start for a in d.availability).strftime("%H:%M"),
            "end": max(a.end for a in d.availability).strftime("%H:%M"), "uniform": uniform}


def doctor_out(d: Doctor, consultas: int = 0) -> dict:
    return {
        "id": d.id, "user_id": d.user_id, "name": d.user.name, "crm": d.crm_label, "crm_numero": d.crm, "uf": d.uf,
        "esp": d.especialidade, "email": d.user.email, "telefone": d.telefone or "—",
        "cidade": d.cidade or "—", "bio": d.bio or "",
        "status": "Ativo" if d.user.is_active else "Inativo",
        "empresas": len(d.company_links), "consultas": consultas,
        "desde": u.fmt_month_year(d.created_at),
        "empresaList": [l.company.fantasia for l in d.company_links],
        "horarios": availability_summary(d), "agenda": agenda_simple(d),
        "certificacoes": json.loads(d.certificacoes) if d.certificacoes else [],
        "certificado": {"subject": d.cert_subject, "valid_until": u.fmt_date(d.cert_valid_until.date())}
        if d.cert_subject and d.cert_valid_until else None,
    }


# ------------------------------------------------------------------ Funcionário
def last_exam(e: Employee) -> Consultation | None:
    done = [c for c in e.consultations if c.status in DONE]
    return max(done, key=lambda c: c.scheduled_at) if done else None


def risks_of(position: Position | None) -> list[dict]:
    if not position:
        return []
    return [{"id": r.id, "name": r.name, "tipo": r.tipo, "type": r.color} for r in position.risks]


def employee_out(e: Employee) -> dict:
    last = last_exam(e)
    last_date = last.scheduled_at.date() if last else None
    # Funcionário sem consulta no sistema: usamos a data de admissão como referência.
    status, due = u.periodic_status(last_date or e.admissao, e.status.value)
    dept = e.position.department if e.position else None
    return {
        "id": e.id, "name": e.name, "cpf": e.cpf, "rg": e.rg or "—", "matricula": e.matricula or "",
        "nascimento": u.fmt_date(e.nascimento), "nascimento_iso": e.nascimento.isoformat() if e.nascimento else "",
        "idade": u.age(e.nascimento), "sexo": e.sexo or "—", "email": e.email or "", "telefone": e.telefone or "",
        "admissao": u.fmt_date(e.admissao), "admissao_iso": e.admissao.isoformat() if e.admissao else "",
        "status": e.status.value, "company_id": e.company_id, "empresa": e.company.fantasia,
        "empresa_razao": e.company.razao, "dept": dept.name if dept else "—", "dept_id": dept.id if dept else None,
        "cargo": e.position.name if e.position else "—", "position_id": e.position_id,
        "ultimo": f"{last.tipo.value} {u.fmt_date(last.scheduled_at)}" if last else "—",
        "ultimo_data": u.fmt_date(last.scheduled_at) if last else "—",
        "periodico": status, "periodico_variant": u.periodic_variant(status),
        "proximo": u.fmt_date(due) if due else "—",
        "riscos": risks_of(e.position),
        "exames": sum(1 for c in e.consultations if c.status in DONE),
        "asos": sum(1 for c in e.consultations if c.aso is not None),
    }


# ------------------------------------------------------------------ Consulta
def consultation_out(c: Consultation, include_record: bool = False, include_token: bool = False) -> dict:
    e = c.employee
    dept = e.position.department if e.position else None
    data = {
        "id": c.id, "code": f"#{c.id:04d}",
        "employee_id": e.id, "func": e.name, "cpf": e.cpf, "dept": dept.name if dept else "—",
        "cargo": e.position.name if e.position else "—", "idade": u.age(e.nascimento), "sexo": e.sexo or "—",
        "company_id": c.company_id, "empresa": c.company.fantasia, "empresa_razao": c.company.razao,
        "empresa_cnpj": c.company.cnpj,
        "doctor_id": c.doctor_id, "medico": c.doctor.user.name, "crm": c.doctor.crm_label,
        "tipo": c.tipo.value, "data": u.fmt_datetime(c.scheduled_at), "scheduled_at": c.scheduled_at.isoformat(),
        "hora": c.scheduled_at.strftime("%H:%M"),
        "duracao": u.duration_label(c.started_at, c.ended_at),
        "status": c.status.value, "resultado": c.resultado.value if c.resultado else "—",
        "restricoes": c.restricoes or "", "obs": c.observacoes or c.restricoes or c.conduta or "",
        "aso": c.aso is not None, "aso_id": c.aso.id if c.aso else None,
        # signed_at (e não signed_pdf, que é pesado e carregado só no download) indica a assinatura digital
        "aso_signed": bool(c.aso and c.aso.signed_at),
        "live": c.status in (ConsultationStatus.em_andamento, ConsultationStatus.em_espera),
        "waiting_since": c.waiting_since.isoformat() if c.waiting_since else None,
        "riscos": risks_of(e.position),
    }
    if include_record:
        data["record"] = {k: getattr(c, k) or "" for k in (
            "queixa", "historia", "antecedentes", "exame_fisico", "pa", "fc", "altura", "peso", "cid", "conduta")}
    if include_token:
        data["token"] = c.token
    return data


EXAM_LABELS = {
    ExamType.admissional: "Admissional", ExamType.periodico: "Periódico",
    ExamType.retorno: "Retorno ao Trabalho", ExamType.mudanca: "Mudança de Função",
    ExamType.demissional: "Demissional",
}
