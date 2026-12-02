"""
ETAPA 5 — Dependências de autenticação/autorização.

No FastAPI, "dependências" são funções que rodam antes do endpoint.
Aqui elas leem o token, carregam o usuário e barram quem não tem permissão:

    @router.get("/algo")
    def algo(user: User = Depends(require_role(Role.admin))): ...
"""
from collections.abc import Callable

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import Doctor, Employee, Role, User

bearer = HTTPBearer(auto_error=False)

UNAUTHORIZED = HTTPException(status.HTTP_401_UNAUTHORIZED, "Não autenticado", headers={"WWW-Authenticate": "Bearer"})


def _payload(creds: HTTPAuthorizationCredentials | None) -> dict:
    if creds is None:
        raise UNAUTHORIZED
    from .security import decode_token
    try:
        return decode_token(creds.credentials)
    except jwt.PyJWTError:
        raise UNAUTHORIZED


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> User:
    """Usuário logado (admin, RH ou médico)."""
    payload = _payload(creds)
    if payload.get("role") == Role.employee.value:
        raise UNAUTHORIZED
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
        raise UNAUTHORIZED
    from .security import token_revoked
    if token_revoked(payload, user.password_changed_at):
        raise UNAUTHORIZED
    return user


def require_role(*roles: Role) -> Callable[..., User]:
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Sem permissão para este recurso")
        return user
    return checker


def get_current_doctor(user: User = Depends(require_role(Role.doctor)), db: Session = Depends(get_db)) -> Doctor:
    doctor = db.query(Doctor).filter(Doctor.user_id == user.id).first()
    if doctor is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Perfil de médico não encontrado")
    return doctor


def get_company_user(user: User = Depends(require_role(Role.company))) -> User:
    if user.company_id is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Usuário sem empresa vinculada")
    if user.company and not user.company.active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Empresa desativada")
    return user


def get_current_employee(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> Employee:
    """Funcionário logado pela Área do Funcionário (login por código)."""
    payload = _payload(creds)
    if payload.get("role") != Role.employee.value:
        raise UNAUTHORIZED
    employee = db.get(Employee, int(payload["sub"]))
    if employee is None:
        raise UNAUTHORIZED
    return employee
