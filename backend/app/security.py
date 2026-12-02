"""
ETAPA 4 — Segurança: senhas e tokens.

- Senhas NUNCA são salvas em texto puro: guardamos o hash bcrypt.
- Após o login, a API devolve um token JWT assinado com SECRET_KEY.
  O front envia esse token no cabeçalho `Authorization: Bearer <token>`
  e a API confere a assinatura a cada requisição (sem precisar de sessão).
"""
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import settings


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(password.encode(), password_hash.encode())
    except ValueError:
        return False


def _password_marker(password_changed_at: datetime | None) -> int:
    """Identifica a "versão" da senha (milissegundos da última troca; 0 = nunca trocada)."""
    return int(password_changed_at.timestamp() * 1000) if password_changed_at else 0


def create_access_token(subject: str, role: str, minutes: int | None = None,
                        password_changed_at: datetime | None = None) -> str:
    """`subject` identifica quem é (id do usuário ou do funcionário); `role` o perfil.

    Para admin/RH/médico, o token leva a versão da senha (`pwd`): quando a senha
    muda, os tokens antigos deixam de valer (ver `token_revoked`).
    """
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=minutes or settings.access_token_minutes)
    payload = {"sub": subject, "role": role, "iat": now, "exp": expire, "pwd": _password_marker(password_changed_at)}
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def set_password(user, password: str) -> None:
    """Grava a nova senha e invalida os logins (tokens) emitidos antes da troca."""
    user.password_hash = hash_password(password)
    user.password_changed_at = datetime.now()


def token_revoked(payload: dict, password_changed_at: datetime | None) -> bool:
    """True se o token foi emitido para uma versão anterior da senha."""
    return payload.get("pwd", 0) != _password_marker(password_changed_at)


def decode_token(token: str) -> dict:
    """Lança jwt.PyJWTError se o token for inválido ou estiver expirado."""
    return jwt.decode(token, settings.secret_key, algorithms=[settings.jwt_algorithm])


def new_magic_token() -> str:
    """Token aleatório e impossível de adivinhar para o link da teleconsulta."""
    return secrets.token_urlsafe(24)


def new_numeric_code(digits: int = 6) -> str:
    return "".join(secrets.choice("0123456789") for _ in range(digits))
