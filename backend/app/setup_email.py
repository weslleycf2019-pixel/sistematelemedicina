"""
Assistente de configuração do envio de e-mail (Gmail).

Pergunta o endereço Gmail e a senha de app, envia um e-mail de teste e,
se der certo, grava SMTP_USER e SMTP_PASSWORD no backend/.env.
A senha é digitada sem aparecer na tela e não é impressa em lugar nenhum.

Uso (dentro de backend/, num terminal normal):
    .venv\\Scripts\\python -m app.setup_email
"""
import getpass
import re
import sys
from dataclasses import replace

from .config import BASE_DIR, settings
from .services import mailer

ENV = BASE_DIR / ".env"


def _set_env(text: str, key: str, value: str) -> str:
    line = f"{key}={value}"
    pattern = re.compile(rf"^{re.escape(key)}=.*$", re.MULTILINE)
    if pattern.search(text):
        return pattern.sub(lambda _: line, text, count=1)
    return text.rstrip() + "\n" + line + "\n"


def main() -> int:
    print("Configuração do e-mail do TeleConsult (Gmail)\n")
    print("Antes, crie uma senha de app em https://myaccount.google.com/apppasswords")
    print("(precisa da verificação em duas etapas ativada na conta).\n")

    user = input("Endereço Gmail que vai enviar os e-mails: ").strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", user):
        print("Endereço inválido.")
        return 1
    password = getpass.getpass("Senha de app (16 letras, não aparece ao digitar): ").replace(" ", "")
    if len(password) != 16:
        print(f"A senha de app tem 16 letras; você digitou {len(password)}. Confira e rode de novo.")
        return 1
    to = input(f"Enviar o e-mail de teste para [{user}]: ").strip() or user

    # Testa com os dados digitados antes de gravar qualquer coisa.
    mailer.settings = replace(settings, smtp_user=user, smtp_password=password)
    print("\nEnviando e-mail de teste...")
    try:
        mailer.send_email(to, "Teste de e-mail do TeleConsult", "Se você recebeu esta mensagem, o envio está funcionando.",
                          mailer._html("Teste de e-mail", ["Se você recebeu esta mensagem, o envio de e-mails está funcionando."]))
    except mailer.MailError as e:
        print(f"Falhou: {e}.")
        print("Nada foi gravado no .env. Confira o endereço e a senha de app e rode de novo.")
        return 1

    text = ENV.read_text(encoding="utf-8") if ENV.exists() else ""
    text = _set_env(text, "SMTP_USER", user)
    text = _set_env(text, "SMTP_PASSWORD", password)
    ENV.write_text(text, encoding="utf-8")
    print(f"Pronto! E-mail de teste enviado para {to} (confira também o spam).")
    print("Configuração gravada no backend/.env. Reinicie o back-end para começar a usar.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (KeyboardInterrupt, EOFError):
        print("\nCancelado.")
        sys.exit(1)
