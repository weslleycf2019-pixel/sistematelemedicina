"""
Envio de SMS pelo Twilio (https://www.twilio.com), usando só a biblioteca padrão.

Configuração no backend/.env:
    TWILIO_ACCOUNT_SID=AC...        (painel do Twilio → Account Info)
    TWILIO_AUTH_TOKEN=...
    SMS_FROM=+1XXXXXXXXXX           (número comprado no Twilio) ou MG... (Messaging Service)

Sem esses três campos o SMS NÃO é enviado: o texto só é impresso no terminal do
backend (igual ao e-mail sem SMTP).

Testar a configuração (dentro de backend/):
    .venv\\Scripts\\python -m app.services.sms 21999998888
"""
import base64
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

from ..config import settings


class SmsError(Exception):
    """Falha ao enviar o SMS (credenciais, número inválido, sem saldo...)."""


def sms_enabled() -> bool:
    return bool(settings.twilio_account_sid and settings.twilio_auth_token and settings.sms_from)


def normalize_phone(raw: str | None) -> str | None:
    """Converte um telefone brasileiro para o formato internacional (+5521999998888).

    Aceita "(21) 99999-8888", "21999998888", "+55 21 99999-8888"... Devolve None se não parecer um celular/telefone válido.
    """
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("0"):
        digits = digits.lstrip("0")
    if len(digits) in (10, 11):          # DDD + número
        digits = "55" + digits
    if digits.startswith("55") and len(digits) in (12, 13):
        return "+" + digits
    return None


def send_sms(to: str | None, text: str) -> bool:
    """Envia o SMS. Retorna False se o Twilio não estiver configurado; lança SmsError se falhar."""
    phone = normalize_phone(to)
    if phone is None:
        raise SmsError(f"telefone inválido ({to or 'vazio'})")
    if not sms_enabled():
        print(f"[TeleConsult] (SMS NÃO enviado: Twilio não configurado) Para: {phone}\n{text}\n")
        return False
    sid = settings.twilio_account_sid
    fields = {"To": phone, "Body": text}
    fields["MessagingServiceSid" if settings.sms_from.startswith("MG") else "From"] = settings.sms_from
    req = urllib.request.Request(
        f"https://api.twilio.com/2010-04-01/Accounts/{urllib.parse.quote(sid)}/Messages.json",
        data=urllib.parse.urlencode(fields).encode(), method="POST",
        headers={"Authorization": "Basic " + base64.b64encode(f"{sid}:{settings.twilio_auth_token}".encode()).decode()})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            resp.read()
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read().decode()).get("message", "")
        except (ValueError, OSError):
            detail = ""
        if e.code == 401:
            raise SmsError("o Twilio recusou o login (confira TWILIO_ACCOUNT_SID e TWILIO_AUTH_TOKEN)") from e
        raise SmsError(f"o Twilio recusou o envio para {phone}: {detail or e.code}") from e
    except OSError as e:
        raise SmsError(f"falha ao conectar no Twilio ({e.__class__.__name__})") from e
    return True


# ------------------------------------------------------------------ Mensagens (curtas: 1 SMS = 160 caracteres)
def _link(token: str) -> str:
    return f"{settings.frontend_url.rstrip('/')}/consultation/{token}"


def sms_consultation_link(phone: str | None, exam: str, when: str, token: str, rescheduled: bool = False) -> bool:
    verb = "remarcado" if rescheduled else "agendado"
    return send_sms(phone, f"{settings.smtp_from_name}: seu exame {exam} foi {verb} para {when}. "
                           f"Entre pelo link: {_link(token)}")


def sms_consultation_reminder(phone: str | None, exam: str, when: str, token: str, ahead: str) -> bool:
    return send_sms(phone, f"{settings.smtp_from_name}: lembrete, seu exame {exam} é {ahead} ({when}). "
                           f"Link: {_link(token)}")


def sms_consultation_cancelled(phone: str | None, exam: str, when: str) -> bool:
    return send_sms(phone, f"{settings.smtp_from_name}: seu exame {exam} de {when} foi cancelado. "
                           "O RH da sua empresa vai entrar em contato.")


def sms_employee_code(phone: str | None, code: str, minutes: int) -> bool:
    return send_sms(phone, f"{settings.smtp_from_name}: seu código de acesso é {code}. Vale por {minutes} minutos.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Uso: python -m app.services.sms 21999998888")
        raise SystemExit(1)
    if not sms_enabled():
        print("Twilio não configurado: preencha TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e SMS_FROM no backend/.env")
        raise SystemExit(1)
    try:
        send_sms(sys.argv[1], f"Teste de SMS do {settings.smtp_from_name}: o envio está funcionando.")
    except SmsError as e:
        print(f"Falhou: {e}")
        raise SystemExit(1)
    print(f"SMS de teste enviado para {normalize_phone(sys.argv[1])}.")
