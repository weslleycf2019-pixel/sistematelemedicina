"""
Recursos usados por mais de um portal: notificações, download do ASO
e de documentos (com checagem de quem pode baixar o quê).
"""
from pathlib import PureWindowsPath
from urllib.parse import quote

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import get_current_user
from ..models import Aso, Consultation, Doctor, Document, Notification, Role, User
from ..security import decode_token, token_revoked
from ..services.aso_pdf import build_aso_pdf
from ..services.utils import time_ago

router = APIRouter(prefix="/api", tags=["Comum"])


@router.get("/notifications")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (db.query(Notification).filter(Notification.user_id == user.id)
             .order_by(Notification.created_at.desc()).limit(20).all())
    return [{"id": n.id, "text": n.text, "time": time_ago(n.created_at), "read": n.read} for n in items]


@router.post("/notifications/read-all")
def read_all(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == user.id).update({"read": True})
    db.commit()
    return {"ok": True}


def _can_access(db: Session, token: str | None, consultation: Consultation, magic: str | None) -> bool:
    """Admin, RH da empresa, médico da consulta, o próprio funcionário ou o magic link."""
    if magic and magic == consultation.token:
        return True
    if not token:
        return False
    try:
        payload = decode_token(token)
    except jwt.PyJWTError:
        return False
    role, sub = payload.get("role"), int(payload["sub"])
    if role == Role.employee.value:
        return sub == consultation.employee_id
    user = db.get(User, sub)
    if user is None or not user.is_active or token_revoked(payload, user.password_changed_at):
        return False
    if user.role == Role.admin:
        return True
    if user.role == Role.company:
        return user.company_id == consultation.company_id
    if user.role == Role.doctor:
        doctor = db.query(Doctor).filter(Doctor.user_id == user.id).first()
        return doctor is not None and doctor.id == consultation.doctor_id
    return False


# Os downloads aceitam o token na query string (?token=) porque são abertos
# em uma nova aba/link do navegador, onde não dá para mandar cabeçalho.
@router.get("/asos/{aso_id}/pdf")
def download_aso(aso_id: int, token: str | None = Query(None), magic: str | None = Query(None),
                 db: Session = Depends(get_db)):
    aso = db.get(Aso, aso_id)
    if aso is None:
        raise HTTPException(404, "ASO não encontrado")
    if not _can_access(db, token, aso.consultation, magic):
        raise HTTPException(403, "Sem permissão")
    name = f"ASO_{aso.consultation.employee.name.replace(' ', '_')}_{aso.id:06d}.pdf"
    # Cabeçalhos HTTP só aceitam ASCII: nomes com acento vão no formato RFC 5987 (filename*).
    ascii_name = name.encode("ascii", "ignore").decode()
    # Assinado: entrega exatamente os bytes assinados (regerar invalidaria a assinatura).
    pdf = aso.signed_pdf if aso.signed_pdf is not None else build_aso_pdf(aso)
    return Response(pdf, media_type="application/pdf", headers={
        "Content-Disposition": f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}"})


@router.get("/documents/{doc_id}/download")
def download_document(doc_id: int, token: str | None = Query(None), magic: str | None = Query(None),
                      db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if doc is None or doc.consultation is None:
        raise HTTPException(404, "Documento não encontrado")
    if not _can_access(db, token, doc.consultation, magic):
        raise HTTPException(403, "Sem permissão")
    # Registros antigos guardavam o caminho completo (ex.: C:\...\uploads\x.pdf): usa só o nome do arquivo,
    # sempre dentro da pasta de uploads atual (também impede ler arquivos fora dela).
    file = settings.upload_dir / PureWindowsPath(doc.path).name
    if not file.is_file():
        raise HTTPException(404, "Arquivo não encontrado no servidor")
    return FileResponse(file, filename=doc.name)
