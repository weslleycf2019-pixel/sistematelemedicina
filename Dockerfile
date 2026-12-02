# Imagem de produção do TeleConsult: o FastAPI serve a API e o front já compilado.

# ---------- 1) Compila o front-end (React + Vite)
FROM node:22-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---------- 2) Back-end (Python)
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app/backend

COPY backend/requirements.txt ./
RUN pip install -r requirements.txt

COPY backend/app ./app
COPY backend/migrations ./migrations
COPY backend/alembic.ini ./
# main.py procura o build em <raiz>/frontend/dist
COPY --from=frontend /build/dist /app/frontend/dist

# Usuário sem privilégios; uploads ficam num volume
RUN useradd --create-home --uid 1000 teleconsult && mkdir -p /app/backend/uploads && chown -R teleconsult /app/backend/uploads
USER teleconsult

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
# 1 processo: as salas de vídeo, o limite de tentativas e as tarefas automáticas ficam na memória dele.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
