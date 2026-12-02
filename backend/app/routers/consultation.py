"""
ETAPA 12 — Teleconsulta por magic link + WebSocket da videochamada.

Fluxo do funcionário (sem login, só com o link recebido por email/SMS):
  /consultation/<token>          → dados da consulta, teste de câmera, consentimento
  /consultation/<token>/waiting  → sala de espera (WebSocket conectado)
  /consultation/<token>/video    → chamada (WebRTC)
  /consultation/<token>/ended    → resumo e documentos

O médico usa o mesmo WebSocket, autenticado com o token JWT dele.
"""
from datetime import datetime

import jwt
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from ..database import SessionLocal, get_db
from ..models import Consultation, ConsultationStatus, Doctor, Role, User
from ..security import decode_token, token_revoked
from ..services.events import notify_user
from ..services.rtc import rooms
from ..services.turn import ice_servers
from ..services.serializers import DONE, consultation_out
from ..services.utils import MESES, initials

router = APIRouter(tags=["Teleconsulta"])
CLOSED = (ConsultationStatus.cancelada, ConsultationStatus.no_show)


def _by_token(db: Session, token: str) -> Consultation:
    c = db.query(Consultation).filter(Consultation.token == token).first()
    if c is None or c.status in CLOSED or c.token_expires_at < datetime.now():
        raise HTTPException(404, "Link inválido ou expirado")
    return c


@router.get("/api/consultation/{token}")
def info(token: str, db: Session = Depends(get_db)):
    c = _by_token(db, token)
    d = c.scheduled_at
    return {
        "id": c.id, "status": c.status.value, "tipo": c.tipo.value, "empresa": c.company.fantasia,
        "medico": c.doctor.user.name, "medico_initials": initials(c.doctor.user.name),
        "especialidade": c.doctor.especialidade,
        "data": f"{d.day} de {MESES[d.month - 1]}, {d.year} · {d:%H:%M}",
        "paciente": c.employee.name, "paciente_first": c.employee.name.split()[0],
        "paciente_initials": initials(c.employee.name), "consent": c.consent_at is not None,
        "finished": c.status in DONE,
    }


@router.post("/api/consultation/{token}/consent")
def consent(token: str, db: Session = Depends(get_db)):
    c = _by_token(db, token)
    c.consent_at = c.consent_at or datetime.now()  # registro do aceite (CFM 2.314/2022 + LGPD)
    db.commit()
    return {"ok": True}


@router.get("/api/consultation/{token}/summary")
def summary(token: str, db: Session = Depends(get_db)):
    c = _by_token(db, token)
    data = consultation_out(c)
    return {"paciente_first": c.employee.name.split()[0], "medico": c.doctor.user.name, "duracao": data["duracao"],
            "aso_id": data["aso_id"], "status": c.status.value,
            "documents": [{"id": d.id, "name": d.name, "size": f"{max(1, d.size // 1024)} KB"} for d in c.documents]}


# ---------------------------------------------------------------- WebSocket
def _authenticate_ws(db: Session, consultation_id: int, token: str | None, magic: str | None) -> tuple[str, Consultation] | None:
    c = db.get(Consultation, consultation_id)
    if c is None:
        return None
    if magic:
        if magic == c.token and c.status not in CLOSED and c.token_expires_at >= datetime.now():
            return "patient", c
        return None
    if token:
        try:
            payload = decode_token(token)
        except jwt.PyJWTError:
            return None
        if payload.get("role") != Role.doctor.value:
            return None
        user = db.get(User, int(payload["sub"]))
        if user is None or not user.is_active or token_revoked(payload, user.password_changed_at):
            return None
        doctor = db.query(Doctor).filter(Doctor.user_id == user.id).first()
        if doctor and doctor.id == c.doctor_id:
            return "doctor", c
    return None


@router.websocket("/ws/consultation/{consultation_id}")
async def consultation_ws(ws: WebSocket, consultation_id: int, token: str | None = None, magic: str | None = None):
    db = SessionLocal()
    role: str | None = None
    try:
        auth = _authenticate_ws(db, consultation_id, token, magic)
        if auth is None:
            await ws.close(code=4401)
            return
        role, c = auth
        await ws.accept()
        # Primeira mensagem: servidores STUN/TURN (credenciais temporárias, só para quem foi autenticado).
        await ws.send_json({"type": "ice-servers", "servers": ice_servers(f"c{consultation_id}-{role}")})

        if role == "patient" and c.status == ConsultationStatus.agendada:
            # Paciente chegou: entra na "Sala de Espera" do médico.
            c.status = ConsultationStatus.em_espera
            c.waiting_since = datetime.now()
            notify_user(db, c.doctor.user_id, f"{c.employee.name} entrou na sala de espera")
            db.commit()
        await rooms.join(consultation_id, role, ws)

        while True:
            message = await ws.receive_json()
            # offer / answer / ice / media-state / chat: apenas repassa ao outro lado.
            message["from"] = role
            await rooms.broadcast(consultation_id, message, exclude=role)
    except WebSocketDisconnect:
        pass
    finally:
        if role is not None:
            await rooms.leave(consultation_id, role, ws)
        db.close()
