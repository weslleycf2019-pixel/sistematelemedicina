"""
ETAPA 11 — Área do Funcionário (/api/employee/...).

O funcionário entra com email/CPF + código e vê seus exames, documentos
(ASOs, receitas, laudos) e o próprio prontuário.
"""
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_employee
from ..models import Consultation, ConsultationStatus, Employee
from ..services.scheduling import get_setting
from ..services.serializers import DONE, consultation_out
from ..services.utils import fmt_date, initials, next_slot_label

router = APIRouter(prefix="/api/employee", tags=["Área do Funcionário"])
Emp = Depends(get_current_employee)


def _done(e: Employee) -> list[Consultation]:
    return sorted((c for c in e.consultations if c.status in DONE), key=lambda c: c.scheduled_at, reverse=True)


@router.get("/dashboard")
def dashboard(employee: Employee = Emp, db: Session = Depends(get_db)):
    upcoming = (db.query(Consultation).filter(
        Consultation.employee_id == employee.id,
        Consultation.status.in_([ConsultationStatus.agendada, ConsultationStatus.em_espera, ConsultationStatus.em_andamento]),
        Consultation.scheduled_at >= datetime.now() - timedelta(hours=1))
        .order_by(Consultation.scheduled_at).first())
    done = _done(employee)
    docs = sum(1 for c in done if c.aso) + sum(len(c.documents) for c in employee.consultations)
    return {
        "name": employee.name, "first_name": employee.name.split()[0], "initials": initials(employee.name),
        "exames": len(done), "documentos": docs,
        "next": {**consultation_out(upcoming, include_token=True), "label": next_slot_label(upcoming.scheduled_at)}
        if upcoming else None,
        "history": [{"date": c.scheduled_at.strftime("%d/%m/%Y %H:%M"), "type": c.tipo.value,
                     "doctor": c.doctor.user.name, "company": c.company.fantasia,
                     "duration": consultation_out(c)["duracao"], "result": c.resultado.value if c.resultado else "—",
                     "aso": c.aso is not None, "aso_id": c.aso.id if c.aso else None} for c in done],
    }


@router.get("/documents")
def documents(employee: Employee = Emp, db: Session = Depends(get_db)):
    validity = int(get_setting(db, "download_validity_days", "30"))
    limit = datetime.now() - timedelta(days=validity * 12)  # ASOs ficam disponíveis por bem mais tempo
    out = []
    for c in _done(employee):
        if c.aso:
            out.append({"id": c.aso.id, "kind": "aso", "name": f"ASO — {c.tipo.value}", "doctor": c.doctor.user.name,
                        "date": fmt_date(c.aso.issued_at), "size": "PDF", "type": "ASOs",
                        "expired": c.aso.issued_at < limit})
    for c in employee.consultations:
        for d in c.documents:
            out.append({"id": d.id, "kind": "document", "name": d.name, "doctor": c.doctor.user.name,
                        "date": fmt_date(d.created_at), "size": f"{max(1, d.size // 1024)} KB", "type": d.kind,
                        "expired": d.created_at < datetime.now() - timedelta(days=validity)})
    return out


@router.get("/records")
def records(employee: Employee = Emp):
    out = []
    for c in _done(employee):
        imc = "—"
        try:
            h, w = float(c.altura or 0) / 100, float((c.peso or "0").replace("kg", "").strip())
            if h and w:
                imc = f"{w / (h * h):.1f}"
        except ValueError:
            pass
        out.append({"date": fmt_date(c.scheduled_at), "doctor": c.doctor.user.name, "type": c.tipo.value,
                    "queixa": c.queixa or "—", "exameFisico": c.exame_fisico or "—", "hipotese": c.cid or "—",
                    "conduta": c.conduta or "—",
                    "vitals": {"pa": c.pa or "—", "fc": c.fc or "—", "peso": f"{c.peso} kg" if c.peso else "—",
                               "altura": f"{c.altura} cm" if c.altura else "—", "imc": imc}})
    return out
