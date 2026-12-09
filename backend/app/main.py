"""
ETAPA 14 — Aplicação FastAPI (ponto de entrada).

Rodar em desenvolvimento (dentro da pasta backend/):
    .venv\\Scripts\\activate
    uvicorn app.main:app --reload

Documentação interativa da API (gerada automaticamente):
    http://localhost:8000/docs
"""
import asyncio
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import settings
from .database import SessionLocal
from .migrate import run_migrations
from .routers import admin, admin_sst, auth, common, company, consultation, doctor, employee
from .seed import seed
from .services.jobs import scheduler_loop
from .services.mailer import email_enabled


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Ao iniciar: aplica as migrações do banco (cria/atualiza tabelas) e popula os dados de demonstração.
    run_migrations()
    if settings.seed_demo_data:
        with SessionLocal() as db:
            seed(db)
    if not email_enabled():
        print("[TeleConsult] AVISO: envio de e-mail desligado (SMTP_USER/SMTP_PASSWORD vazios no .env). "
              "Convites, códigos e links só aparecem neste terminal.")
    # Lembretes, no-show automático e alertas, a cada minuto.
    jobs = asyncio.create_task(scheduler_loop()) if settings.jobs_enabled else None
    yield
    if jobs:
        jobs.cancel()
        with suppress(asyncio.CancelledError):
            await jobs


_docs = {} if settings.docs_enabled else {"docs_url": None, "redoc_url": None, "openapi_url": None}
app = FastAPI(title="TeleConsult API", version="1.0.0",
              description="API da plataforma de telemedicina ocupacional TeleConsult.", lifespan=lifespan, **_docs)

# CORS: permite que o front (em outra porta/domínio) chame a API.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)

for r in (auth, common, admin, admin_sst, company, doctor, employee, consultation):
    app.include_router(r.router)


@app.get("/api/health", tags=["Comum"])
def health():
    return {"status": "ok"}


# Em produção, o build do front (frontend/dist) é servido pelo próprio FastAPI.
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    DIST_ROOT = DIST.resolve()

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        # resolve() + is_relative_to impedem sair da pasta do build com "../" (ex.: /..%2F..%2Fbackend%2F.env).
        file = (DIST_ROOT / full_path).resolve()
        if file.is_file() and file.is_relative_to(DIST_ROOT):
            return FileResponse(file)
        return FileResponse(DIST_ROOT / "index.html")
