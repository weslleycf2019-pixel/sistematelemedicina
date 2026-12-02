"""
ETAPA 2 — Conexão com o banco de dados (SQLAlchemy 2.0).

- `engine`: a conexão física com o banco.
- `SessionLocal`: fábrica de sessões (uma "conversa" com o banco por requisição).
- `Base`: classe-mãe de todos os modelos (tabelas).
- `get_db`: dependência do FastAPI que abre uma sessão e garante que ela
  seja fechada ao final da requisição.
"""
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings

# SQLite precisa desse parâmetro porque o FastAPI usa várias threads.
connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}

engine = create_engine(settings.database_url, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
