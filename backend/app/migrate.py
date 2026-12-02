"""
Aplica as migrações do banco (Alembic) ao iniciar o back-end.

- Banco novo: cria todas as tabelas pelas migrações.
- Banco criado antes do Alembic existir (só com create_all): marca como
  "na versão inicial" e aplica apenas as migrações seguintes, sem perder dados.
"""
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from .database import engine

BACKEND_DIR = Path(__file__).resolve().parent.parent
BASELINE = "0001"


def _config() -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    return cfg


def run_migrations(target_engine=None) -> None:
    cfg = _config()
    with (target_engine or engine).begin() as connection:
        cfg.attributes["connection"] = connection
        tables = set(inspect(connection).get_table_names())
        if "users" in tables and "alembic_version" not in tables:
            command.stamp(cfg, BASELINE)
        command.upgrade(cfg, "head")
