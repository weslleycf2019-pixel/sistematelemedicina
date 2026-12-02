"""
ETAPA 7 — Autenticação.

Dois fluxos:
1) Admin, RH e Médico: email + senha  →  token JWT.
2) Funcionário: informa email/CPF  →  recebe código de 6 dígitos  →  token JWT.
   (o funcionário não tem senha; o acesso é liberado pelo cadastro da empresa)
"""
from datetime import datetime, timedelta

import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import get_current_employee, get_current_user
from ..models import Doctor, Employee, EmployeeStatus, PasswordResetToken, Role, User, VerificationCode
from ..schemas import (
    ChangePasswordIn, EmployeeCodeRequest, EmployeeCodeVerify, ForgotPasswordIn, LoginIn, ResetPasswordIn,
)
from ..security import create_access_token, hash_password, new_numeric_code, set_password, verify_password
from ..services.events import log_activity
from ..services.mailer import MailError, send_employee_code, send_password_reset
from ..services.ratelimit import client_ip, limiter
from ..services.sms import SmsError, normalize_phone, sms_employee_code
from ..services.utils import format_cpf, initials, is_valid_cpf, mask_email

router = APIRouter(prefix="/api/auth", tags=["Autenticação"])

CODE_TTL_MIN = 10
MAX_ATTEMPTS = 5
LOGIN_MAX_FAILS, LOGIN_MAX_FAILS_IP, LOGIN_WINDOW_S = 5, 20, 15 * 60
RESET_TTL_MIN = 60


def me_out(user: User, db: Session) -> dict:
    data = {"id": user.id, "name": user.name, "email": user.email, "role": user.role.value,
            "initials": initials(user.name)}
    if user.role == Role.company and user.company:
        data.update(company_id=user.company_id, company_name=user.company.razao,
                    company_initials=initials(user.company.fantasia), company_role=user.company_role)
        data["subtitle"] = "Gestor de RH"
    elif user.role == Role.doctor:
        d = db.query(Doctor).filter(Doctor.user_id == user.id).first()
        if d:
            data.update(doctor_id=d.id, crm=d.crm_label, subtitle=d.especialidade)
    else:
        data["subtitle"] = "Administrador"
    return data


@router.post("/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    ip = client_ip(request)
    # Até 5 senhas erradas por e-mail (a partir do mesmo IP) e 20 por IP a cada 15 min.
    key_email, key_ip = f"login:{ip}:{email}", f"login-ip:{ip}"
    limiter.check(key_email, LOGIN_MAX_FAILS, LOGIN_WINDOW_S, "Muitas tentativas de login para este e-mail.")
    limiter.check(key_ip, LOGIN_MAX_FAILS_IP, LOGIN_WINDOW_S, "Muitas tentativas de login.")
    user = db.query(User).filter(User.email == email).first()
    # Mesma mensagem para "email não existe" e "senha errada": não revela quais emails existem.
    if user is None or not verify_password(body.password, user.password_hash):
        limiter.hit(key_email)
        limiter.hit(key_ip)
        raise HTTPException(401, "Email ou senha incorretos")
    limiter.reset(key_email)
    if user.role.value != body.portal:
        raise HTTPException(403, "Este usuário não tem acesso a este portal")
    if not user.is_active:
        raise HTTPException(403, "Usuário desativado. Contate o administrador.")
    if user.role == Role.company and user.company and not user.company.active:
        raise HTTPException(403, "Empresa desativada. Contate o administrador.")

    user.last_login = datetime.now()
    if user.role == Role.admin:
        log_activity(db, "Auth", "Login administrativo realizado", user.name)
    db.commit()
    return {"access_token": create_access_token(str(user.id), user.role.value, password_changed_at=user.password_changed_at), "user": me_out(user, db)}


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return me_out(user, db)


# ---------------------------------------------------------------- Entrada rápida (só no modo demonstração)
# Contas criadas pelo seed.py. A rota só existe de fato com DEV_MODE=true E SEED_DEMO_DATA=true;
# em produção (ou com dados reais) responde 404 e os botões nem aparecem nas telas.
DEMO_ACCOUNTS = {
    "admin": ("admin@teleconsult.com", "Administrador"),
    "company": ("rh@techcorp.com", "Renata Silva · RH TechCorp"),
    "doctor": ("carlos.silva@teleconsult.com", "Dr. Carlos Silva"),
    "employee": ("maria.santos@techcorp.com", "Maria Santos · funcionária"),
}


def demo_enabled() -> bool:
    return settings.dev_mode and settings.seed_demo_data


@router.get("/demo")
def demo_info():
    if not demo_enabled():
        return {"enabled": False, "accounts": {}}
    return {"enabled": True, "accounts": {p: label for p, (_, label) in DEMO_ACCOUNTS.items()}}


class DemoLoginIn(BaseModel):
    portal: str = Field(pattern="^(admin|company|doctor|employee)$")


@router.post("/demo-login")
def demo_login(body: DemoLoginIn, db: Session = Depends(get_db)):
    if not demo_enabled():
        raise HTTPException(404, "Não encontrado")
    email, _ = DEMO_ACCOUNTS[body.portal]
    if body.portal == "employee":
        e = db.query(Employee).filter(Employee.email == email).first()
        if e is None:
            raise HTTPException(404, "Conta de demonstração não encontrada (o banco tem os dados de demonstração?)")
        return {"access_token": create_access_token(str(e.id), Role.employee.value)}
    user = db.query(User).filter(User.email == email).first()
    if user is None or not user.is_active or user.role.value != body.portal:
        raise HTTPException(404, "Conta de demonstração não encontrada (o banco tem os dados de demonstração?)")
    user.last_login = datetime.now()
    db.commit()
    return {"access_token": create_access_token(str(user.id), user.role.value, password_changed_at=user.password_changed_at)}


@router.post("/change-password")
def change_password(body: ChangePasswordIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Troca a senha do usuário logado (admin, RH ou médico). Exige a senha atual."""
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Senha atual incorreta")
    if body.new_password == body.current_password:
        raise HTTPException(400, "A nova senha deve ser diferente da atual")
    set_password(user, body.new_password)
    log_activity(db, "Auth", f"Senha alterada por {user.email}", user.name)
    db.commit()
    # A troca encerra as outras sessões; devolvemos um token novo para esta continuar logada.
    return {"ok": True, "access_token": create_access_token(str(user.id), user.role.value, password_changed_at=user.password_changed_at)}


# ---------------------------------------------------------------- Esqueci minha senha
def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@router.post("/forgot-password")
def forgot_password(body: ForgotPasswordIn, request: Request, db: Session = Depends(get_db)):
    """Envia um link de redefinição. Responde sempre igual, exista ou não o e-mail."""
    email = body.email.strip().lower()
    ip = client_ip(request)
    limiter.check(f"forgot:{email}", 3, 60 * 60, "Já enviamos vários links para este e-mail.")
    limiter.check(f"forgot-ip:{ip}", 10, 60 * 60, "Muitos pedidos de redefinição.")
    limiter.hit(f"forgot:{email}")
    limiter.hit(f"forgot-ip:{ip}")
    user = db.query(User).filter(User.email == email).first()
    response = {"ok": True, "message": "Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha."}
    if user is None or not user.is_active or user.role == Role.employee:
        return response
    token = secrets.token_urlsafe(32)
    db.query(PasswordResetToken).filter(PasswordResetToken.user_id == user.id,
                                        PasswordResetToken.used_at.is_(None)).update({"used_at": datetime.now()})
    db.add(PasswordResetToken(user_id=user.id, token_hash=_hash_token(token),
                              expires_at=datetime.now() + timedelta(minutes=RESET_TTL_MIN)))
    url = f"{settings.frontend_url.rstrip('/')}/reset-password?token={token}"
    try:
        sent = send_password_reset(user.email, user.name, url, RESET_TTL_MIN)
    except MailError as e:
        print(f"[TeleConsult] Falha ao enviar redefinição para {user.email}: {e}")
        raise HTTPException(502, "Não foi possível enviar o e-mail agora. Tente novamente em instantes.")
    log_activity(db, "Auth", f"Redefinição de senha solicitada para {user.email}", user.name)
    db.commit()
    if not sent:
        print(f"[TeleConsult] Link de redefinição de {user.email}: {url}")
        if settings.dev_mode:
            response["dev_url"] = url
    return response


@router.post("/reset-password")
def reset_password(body: ResetPasswordIn, db: Session = Depends(get_db)):
    rt = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == _hash_token(body.token)).first()
    if rt is None or rt.used_at is not None or rt.expires_at < datetime.now():
        raise HTTPException(400, "Link inválido ou expirado. Peça um novo em \"Esqueci minha senha\".")
    user = db.get(User, rt.user_id)
    if user is None or not user.is_active:
        raise HTTPException(400, "Link inválido ou expirado. Peça um novo em \"Esqueci minha senha\".")
    rt.used_at = datetime.now()
    set_password(user, body.new_password)
    log_activity(db, "Auth", f"Senha redefinida por link para {user.email}", user.name)
    db.commit()
    return {"ok": True, "role": user.role.value}


# ---------------------------------------------------------------- Funcionário
def _find_employee(db: Session, identifier: str) -> Employee | None:
    ident = identifier.strip().lower()
    cpf = format_cpf(ident) if is_valid_cpf(ident) else None
    q = db.query(Employee).filter(Employee.status != EmployeeStatus.desligado)
    return q.filter(or_(Employee.email == ident, Employee.cpf == cpf) if cpf else Employee.email == ident).first()


@router.post("/employee/request-code")
def employee_request_code(body: EmployeeCodeRequest, request: Request, db: Session = Depends(get_db)):
    ip = client_ip(request)
    ident_key = f"code:{body.identifier.strip().lower()}"
    limiter.check(ident_key, 5, 15 * 60, "Muitos códigos pedidos para este cadastro.")
    limiter.check(f"code-ip:{ip}", 20, 15 * 60, "Muitos pedidos de código.")
    limiter.hit(ident_key)
    limiter.hit(f"code-ip:{ip}")
    employee = _find_employee(db, body.identifier)
    phone = normalize_phone(employee.telefone) if employee else None
    if employee is None or not (employee.email or phone):
        raise HTTPException(404, "Não encontramos um cadastro com esse email ou CPF.")

    code = new_numeric_code()
    db.query(VerificationCode).filter(VerificationCode.employee_id == employee.id,
                                      VerificationCode.used.is_(False)).update({"used": True})
    db.add(VerificationCode(employee_id=employee.id, code_hash=hash_password(code),
                            expires_at=datetime.now() + timedelta(minutes=CODE_TTL_MIN)))
    # Por e-mail; quem não tem e-mail cadastrado recebe por SMS.
    try:
        if employee.email:
            sent, sent_to = send_employee_code(employee.email, employee.name, code, CODE_TTL_MIN), mask_email(employee.email)
        else:
            sent, sent_to = sms_employee_code(phone, code, CODE_TTL_MIN), f"celular final {phone[-4:]}"
    except (MailError, SmsError) as e:
        print(f"[TeleConsult] Falha ao enviar código para {employee.name}: {e}")
        raise HTTPException(502, "Não foi possível enviar o código. Tente novamente em instantes.")
    db.commit()

    if not sent:
        print(f"[TeleConsult] Código de acesso de {employee.name}: {code}")
    response = {"sent_to": sent_to, "expires_in_minutes": CODE_TTL_MIN}
    if settings.dev_mode:
        response["dev_code"] = code  # só em desenvolvimento, para testar sem email
    return response


@router.post("/employee/verify")
def employee_verify(body: EmployeeCodeVerify, db: Session = Depends(get_db)):
    employee = _find_employee(db, body.identifier)
    if employee is None:
        raise HTTPException(400, "Código inválido")
    vc = (db.query(VerificationCode)
          .filter(VerificationCode.employee_id == employee.id, VerificationCode.used.is_(False))
          .order_by(VerificationCode.id.desc()).first())
    if vc is None or vc.expires_at < datetime.now() or vc.attempts >= MAX_ATTEMPTS:
        raise HTTPException(400, "Código expirado. Solicite um novo.")
    if not verify_password(body.code, vc.code_hash):
        vc.attempts += 1
        db.commit()
        raise HTTPException(400, "Código inválido")
    vc.used = True
    db.commit()
    return {"access_token": create_access_token(str(employee.id), Role.employee.value),
            "employee": {"id": employee.id, "name": employee.name, "initials": initials(employee.name)}}


@router.get("/employee/me")
def employee_me(employee: Employee = Depends(get_current_employee)):
    return {"id": employee.id, "name": employee.name, "initials": initials(employee.name),
            "email": employee.email}
