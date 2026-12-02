"""
Envio de e-mails (convites, código de acesso do funcionário e link da teleconsulta).

Usa SMTP da biblioteca padrão. Configuração no backend/.env:
    SMTP_USER=sua.conta@gmail.com
    SMTP_PASSWORD=senha de app de 16 letras (https://myaccount.google.com/apppasswords)

Sem SMTP_USER/SMTP_PASSWORD o e-mail NÃO é enviado: o conteúdo só é impresso
no terminal do backend (útil em desenvolvimento).

Testar a configuração (dentro de backend/):
    .venv\\Scripts\\python -m app.services.mailer destino@exemplo.com
"""
import smtplib
import ssl
import sys
from email.message import EmailMessage
from email.utils import formataddr
from html import escape

from ..config import settings

ROLE_LABEL = {"admin": "Painel Administrativo", "company": "Portal da Empresa", "doctor": "Portal do Médico"}
LOGIN_PATH = {"admin": "/admin/login", "company": "/company/login", "doctor": "/doctor/login"}


class MailError(Exception):
    """Falha ao enviar o e-mail (conexão, autenticação, destinatário recusado...)."""


def email_enabled() -> bool:
    return bool(settings.smtp_user and settings.smtp_password)


def _html(title: str, paragraphs: list[str], highlight: str | None = None, button: tuple[str, str] | None = None,
          note: str | None = None) -> str:
    """Monta o corpo HTML. `paragraphs` e `note` já devem vir escapados; `highlight` e `button` são escapados aqui."""
    body = "".join(f'<p style="margin:0 0 14px">{p}</p>' for p in paragraphs)
    if highlight:
        body += (f'<p style="margin:18px 0;padding:14px;background:#f0fdfa;border:1px solid #99f6e4;border-radius:8px;'
                 f'font-family:Consolas,monospace;font-size:18px;letter-spacing:1px;text-align:center">{escape(highlight)}</p>')
    if button:
        label, url = button
        body += (f'<p style="margin:22px 0"><a href="{escape(url)}" style="background:#0f766e;color:#fff;padding:12px 20px;'
                 f'border-radius:8px;text-decoration:none;display:inline-block">{escape(label)}</a></p>'
                 f'<p style="margin:0 0 14px;font-size:12px;color:#64748b">Se o botão não funcionar, copie este endereço: {escape(url)}</p>')
    if note:
        body += f'<p style="margin:0 0 14px">{note}</p>'
    return (f'<div style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a;max-width:560px;margin:auto;padding:24px">'
            f'<p style="color:#0f766e;font-weight:bold;font-size:18px;margin:0 0 20px">{escape(settings.smtp_from_name)}</p>'
            f'<h2 style="font-size:18px;margin:0 0 16px">{escape(title)}</h2>{body}'
            f'<p style="margin-top:28px;font-size:12px;color:#64748b">Mensagem automática, não responda este e-mail.</p></div>')


def send_email(to: str, subject: str, text: str, html: str | None = None) -> bool:
    """Envia o e-mail. Retorna False se o SMTP não estiver configurado; lança MailError se falhar."""
    if not email_enabled():
        print(f"[TeleConsult] (e-mail NÃO enviado: SMTP não configurado) Para: {to} | {subject}\n{text}\n")
        return False
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((settings.smtp_from_name, settings.smtp_user))
    msg["To"] = to
    msg.set_content(text)
    if html:
        msg.add_alternative(html, subtype="html")
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(msg)
    except smtplib.SMTPAuthenticationError as e:
        raise MailError("o servidor de e-mail recusou o login (confira SMTP_USER e a senha de app)") from e
    except smtplib.SMTPRecipientsRefused as e:
        raise MailError(f"o endereço {to} foi recusado") from e
    except (smtplib.SMTPException, OSError) as e:
        raise MailError(f"falha ao conectar no servidor de e-mail ({e.__class__.__name__})") from e
    return True


# ------------------------------------------------------------------ Mensagens
def send_invite(to: str, name: str, role: str, password: str) -> bool:
    url = settings.frontend_url.rstrip("/") + LOGIN_PATH[role]
    portal = ROLE_LABEL[role]
    text = (f"Olá, {name}!\n\nVocê recebeu acesso ao {portal} do {settings.smtp_from_name}.\n\n"
            f"Endereço: {url}\nE-mail: {to}\nSenha provisória: {password}\n\n"
            "Depois de entrar, troque a senha em: menu do usuário → Trocar senha.")
    html = _html(f"Seu acesso ao {portal}", [
        f"Olá, {escape(name)}!",
        f"Você recebeu acesso ao <b>{escape(portal)}</b>. Entre com o e-mail <b>{escape(to)}</b> e a senha provisória abaixo:",
    ], highlight=password, button=("Acessar o portal", url),
        note="Depois de entrar, troque a senha em <b>menu do usuário → Trocar senha</b>.")
    return send_email(to, f"Seu acesso ao {portal}", text, html)


def send_password_reset(to: str, name: str, url: str, minutes: int) -> bool:
    first = name.split()[0]
    text = (f"Olá, {first}!\n\nRecebemos um pedido para redefinir a sua senha no {settings.smtp_from_name}.\n\n"
            f"Crie uma nova senha por este link (vale por {minutes} minutos e só pode ser usado uma vez):\n{url}\n\n"
            "Se você não pediu, ignore este e-mail: sua senha atual continua valendo.")
    html = _html("Redefinir sua senha", [
        f"Olá, {escape(first)}!", "Recebemos um pedido para redefinir a sua senha. Clique no botão para criar uma nova:",
    ], button=("Criar nova senha", url),
        note=f"O link vale por {minutes} minutos e só pode ser usado uma vez. Se você não pediu, ignore este e-mail: sua senha atual continua valendo.")
    return send_email(to, "Redefinição de senha", text, html)


def send_employee_code(to: str, name: str, code: str, minutes: int) -> bool:
    first = name.split()[0]
    text = (f"Olá, {first}!\n\nSeu código de acesso à Área do Funcionário é: {code}\n\n"
            f"Ele vale por {minutes} minutos. Se você não pediu este código, ignore este e-mail.")
    html = _html("Seu código de acesso", [
        f"Olá, {escape(first)}!", "Use o código abaixo para entrar na Área do Funcionário:",
    ], highlight=code, note=f"O código vale por {minutes} minutos. Se você não pediu este código, ignore este e-mail.")
    return send_email(to, f"Código de acesso: {code}", text, html)


def send_consultation_link(to: str, name: str, company: str, doctor: str, exam: str, when: str, token: str,
                           rescheduled: bool = False) -> bool:
    url = f"{settings.frontend_url.rstrip('/')}/consultation/{token}"
    first = name.split()[0]
    verb = "remarcou" if rescheduled else "agendou"
    old_link = " O link enviado antes deixou de valer: use o novo link abaixo." if rescheduled else ""
    text = (f"Olá, {first}!\n\n{company} {verb} seu exame ocupacional por teleconsulta.{old_link}\n\n"
            f"Exame: {exam}\nData: {when}\nMédico(a): {doctor}\n\nLink da consulta: {url}\n\n"
            "Entre alguns minutos antes, de um local silencioso, com câmera e microfone.")
    html = _html("Seu exame foi remarcado" if rescheduled else "Seu exame foi agendado", [
        f"Olá, {escape(first)}!",
        f"<b>{escape(company)}</b> {verb} seu exame ocupacional por teleconsulta.{escape(old_link)}",
        f"<b>Exame:</b> {escape(exam)}<br><b>Data:</b> {escape(when)}<br><b>Médico(a):</b> {escape(doctor)}",
        "Entre alguns minutos antes, de um local silencioso, com câmera e microfone funcionando.",
    ], button=("Entrar na teleconsulta", url))
    subject = f"Exame remarcado: {exam} em {when}" if rescheduled else f"Exame agendado: {exam} em {when}"
    return send_email(to, subject, text, html)


def send_consultation_cancelled(to: str, name: str, company: str, exam: str, when: str, reason: str | None) -> bool:
    first = name.split()[0]
    lines = [f"{company} cancelou o seu exame ocupacional por teleconsulta.", f"Exame: {exam} — {when}"]
    if reason:
        lines.append(f"Motivo: {reason}")
    lines.append("O link que você recebeu deixou de valer. O RH da sua empresa vai entrar em contato se for preciso remarcar.")
    text = f"Olá, {first}!\n\n" + "\n".join(lines)
    html = _html("Seu exame foi cancelado", [f"Olá, {escape(first)}!"] + [escape(x) for x in lines])
    return send_email(to, f"Exame cancelado: {exam} em {when}", text, html)


def send_consultation_reminder(to: str, name: str, doctor: str, exam: str, when: str, token: str, ahead: str) -> bool:
    """Lembrete ao funcionário (`ahead` = "amanhã" ou "em 1 hora")."""
    url = f"{settings.frontend_url.rstrip('/')}/consultation/{token}"
    first = name.split()[0]
    text = (f"Olá, {first}!\n\nLembrete: seu exame ocupacional por teleconsulta é {ahead}.\n\n"
            f"Exame: {exam}\nData: {when}\nMédico(a): {doctor}\n\nLink da consulta: {url}\n\n"
            "Entre alguns minutos antes, de um local silencioso, com câmera e microfone.")
    html = _html(f"Seu exame é {ahead}", [
        f"Olá, {escape(first)}!", f"Lembrete: seu exame ocupacional por teleconsulta é <b>{escape(ahead)}</b>.",
        f"<b>Exame:</b> {escape(exam)}<br><b>Data:</b> {escape(when)}<br><b>Médico(a):</b> {escape(doctor)}",
    ], button=("Entrar na teleconsulta", url),
        note="Entre alguns minutos antes, de um local silencioso, com câmera e microfone funcionando.")
    return send_email(to, f"Lembrete: exame {ahead} ({when})", text, html)


def send_notice(to: str, name: str, subject: str, title: str, lines: list[str], link: tuple[str, str] | None = None) -> bool:
    """Aviso genérico para usuários do sistema (médico, RH). `lines` são textos simples."""
    first = name.split()[0]
    text = f"Olá, {first}!\n\n" + "\n".join(lines)
    if link:
        text += f"\n\n{link[0]}: {link[1]}"
    html = _html(title, [f"Olá, {escape(first)}!"] + [escape(x) for x in lines], button=link)
    return send_email(to, subject, text, html)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Uso: python -m app.services.mailer destino@exemplo.com")
        raise SystemExit(1)
    if not email_enabled():
        print("SMTP não configurado: preencha SMTP_USER e SMTP_PASSWORD no backend/.env")
        raise SystemExit(1)
    try:
        send_email(sys.argv[1], "Teste de e-mail do TeleConsult", "Se você recebeu esta mensagem, o envio está funcionando.",
                   _html("Teste de e-mail", ["Se você recebeu esta mensagem, o envio de e-mails está funcionando."]))
    except MailError as e:
        print(f"Falhou: {e}")
        raise SystemExit(1)
    print(f"E-mail de teste enviado para {sys.argv[1]} (confira também a caixa de spam).")
