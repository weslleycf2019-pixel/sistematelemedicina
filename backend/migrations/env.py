"""
Ambiente do Alembic: usa o mesmo banco (DATABASE_URL) e os mesmos modelos do app.

Criar uma migração depois de mudar app/models.py (dentro de backend/):
    .venv\\Scripts\\alembic revision --autogenerate -m "descrição"
Aplicar (o back-end também aplica sozinho ao iniciar):
    .venv\\Scripts\\alembic upgrade head
"""
from alembic import context

from app import models  # noqa: F401  (registra as tabelas no metadata)
from app.database import Base, engine

target_metadata = Base.metadata


def run_migrations_online() -> None:
    connection = context.config.attributes.get("connection")
    if connection is not None:  # chamado pelo app (app/migrate.py), que já abriu a conexão
        _run(connection)
        return
    with engine.connect() as connection:
        _run(connection)


def _run(connection) -> None:
    context.configure(
        connection=connection, target_metadata=target_metadata,
        # SQLite não altera colunas no lugar: o modo "batch" recria a tabela quando preciso.
        render_as_batch=connection.dialect.name == "sqlite", compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_offline() -> None:
    """`alembic upgrade head --sql`: só escreve o SQL (útil para conferir antes de aplicar)."""
    context.configure(url=engine.url.render_as_string(hide_password=False), target_metadata=target_metadata,
                      literal_binds=True, dialect_opts={"paramstyle": "named"})
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
