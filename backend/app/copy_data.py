"""
Copia todos os dados de um banco para outro — usado para levar o SQLite local
(o que você já cadastrou) para o PostgreSQL do servidor.

Uso (dentro de backend/):
    .venv\\Scripts\\python -m app.copy_data --from sqlite:///teleconsult.db --to postgresql+psycopg://usuario:senha@host:5432/teleconsult

No servidor com Docker, veja deploy/DEPLOY.md ("Levar os dados atuais").

- O destino recebe as tabelas pelas migrações e PRECISA estar vazio (nada é sobrescrito).
- O banco de origem não é alterado.
"""
import argparse
import sys

from sqlalchemy import create_engine, func, insert, select, text

from . import models  # noqa: F401  (registra as tabelas)
from .database import Base
from .migrate import run_migrations

CHUNK = 500


def copy_all(src_url: str, dst_url: str) -> dict[str, int]:
    src = create_engine(src_url)
    dst = create_engine(dst_url)
    run_migrations(dst)
    tables = [t for t in Base.metadata.sorted_tables]  # ordem respeita as chaves estrangeiras
    with dst.connect() as d:
        filled = [t.name for t in tables if d.execute(select(func.count()).select_from(t)).scalar()]
    if filled:
        raise SystemExit(f"O banco de destino já tem dados em: {', '.join(filled)}. Use um banco vazio.")

    counts: dict[str, int] = {}
    with src.connect() as s, dst.begin() as d:
        for t in tables:
            rows = [dict(r) for r in s.execute(select(t)).mappings()]
            for i in range(0, len(rows), CHUNK):
                d.execute(insert(t), rows[i:i + CHUNK])
            counts[t.name] = len(rows)
        if dst.dialect.name == "postgresql":
            # Os ids foram copiados como estão: ajusta os contadores para os próximos cadastros.
            for t in tables:
                if "id" in t.c and t.c.id.primary_key:
                    d.execute(text(f"SELECT setval(pg_get_serial_sequence('{t.name}', 'id'), "
                                   f"COALESCE((SELECT MAX(id) FROM {t.name}), 1), "
                                   f"(SELECT MAX(id) FROM {t.name}) IS NOT NULL)"))
    return counts


def main() -> int:
    p = argparse.ArgumentParser(description="Copia os dados de um banco TeleConsult para outro (vazio).")
    p.add_argument("--from", dest="src", required=True, help="URL do banco de origem (ex.: sqlite:///teleconsult.db)")
    p.add_argument("--to", dest="dst", required=True, help="URL do banco de destino (ex.: postgresql+psycopg://...)")
    args = p.parse_args()
    counts = copy_all(args.src, args.dst)
    for name, n in counts.items():
        print(f"  {name:<24} {n}")
    print(f"Pronto: {sum(counts.values())} registros copiados.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
