"""
ETAPA 1 — Configuração.

Todas as configurações vêm de variáveis de ambiente (ou do arquivo .env).
Assim o mesmo código roda em desenvolvimento e produção sem alterações.
"""
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

# Pasta "backend/" — usada para achar o .env e a pasta de uploads.
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "sim"}


@dataclass(frozen=True)
class Settings:
    secret_key: str = os.getenv("SECRET_KEY", "dev-secret-somente-para-desenvolvimento-troque-em-producao")
    database_url: str = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'teleconsult.db'}")
    access_token_minutes: int = int(os.getenv("ACCESS_TOKEN_MINUTES", "720"))
    frontend_url: str = os.getenv("FRONTEND_URL", "http://localhost:5173")
    dev_mode: bool = _bool("DEV_MODE", True)
    seed_demo_data: bool = _bool("SEED_DEMO_DATA", True)
    # Lembretes, no-show automático e alertas (app/services/jobs.py), executados a cada minuto.
    jobs_enabled: bool = _bool("JOBS_ENABLED", True)
    # Documentação interativa da API (/docs). Em produção, deixe desligada.
    docs_enabled: bool = _bool("DOCS_ENABLED", True)
    # Envio de e-mail (SMTP). Para Gmail: smtp.gmail.com, porta 587 e uma "senha de app".
    smtp_host: str = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port: int = int(os.getenv("SMTP_PORT", "587"))
    smtp_user: str = os.getenv("SMTP_USER", "").strip()
    # A senha de app do Google é exibida com espaços ("abcd efgh ..."): eles são removidos.
    smtp_password: str = os.getenv("SMTP_PASSWORD", "").replace(" ", "")
    smtp_from_name: str = os.getenv("SMTP_FROM_NAME", "TeleConsult")
    # Envio de SMS (Twilio). Sem SID/token o SMS NÃO é enviado: o texto só aparece no terminal.
    # SMS_FROM: número comprado no Twilio (+1...) ou o SID de um Messaging Service (MG...).
    twilio_account_sid: str = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    twilio_auth_token: str = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    sms_from: str = os.getenv("SMS_FROM", "").strip()
    upload_dir: Path = BASE_DIR / "uploads"
    jwt_algorithm: str = "HS256"


settings = Settings()
settings.upload_dir.mkdir(exist_ok=True)
