"""
Exames complementares do funcionário (audiometria, hemograma, espirometria...).

Cadastrados pelo RH (Portal da Empresa) ou pelo Admin, com data de realização,
resultado e validade. Aparecem para o médico na pré-consulta e saem no ASO.
"""
from datetime import date

from fastapi import HTTPException

from ..models import ComplementaryExam, Employee
from ..schemas import ExamIn
from .utils import fmt_date


def exam_out(x: ComplementaryExam) -> dict:
    today = date.today()
    return {
        "id": x.id, "name": x.name, "date": fmt_date(x.performed_at), "result": x.result or "—",
        "valid": fmt_date(x.valid_until), "ok": bool(x.valid_until and x.valid_until >= today),
        "performed_at": x.performed_at.isoformat() if x.performed_at else "",
        "valid_until": x.valid_until.isoformat() if x.valid_until else "",
        "result_raw": x.result or "",
    }


def employee_exams(e: Employee) -> list[dict]:
    # Mais recentes primeiro; os sem data por último.
    return [exam_out(x) for x in sorted(e.exams, key=lambda x: x.performed_at or date.min, reverse=True)]


def apply_exam(x: ComplementaryExam, body: ExamIn) -> None:
    performed = date.fromisoformat(body.performed_at) if body.performed_at else None
    valid = date.fromisoformat(body.valid_until) if body.valid_until else None
    if performed and performed > date.today():
        raise HTTPException(400, "A data de realização não pode estar no futuro")
    if performed and valid and valid < performed:
        raise HTTPException(400, "A validade não pode ser anterior à data de realização")
    x.name = body.name.strip()
    x.performed_at = performed
    x.result = (body.result or "").strip() or None
    x.valid_until = valid
