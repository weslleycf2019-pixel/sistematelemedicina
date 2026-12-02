"""
Servidores ICE da videochamada (STUN + TURN).

- STUN descobre o endereço público de cada navegador (grátis, sempre ligado).
- TURN retransmite o vídeo quando a conexão direta é bloqueada (redes de empresa,
  4G, firewalls). Sem TURN, parte das chamadas simplesmente não conecta.

Configuração no .env (escolha UMA forma de credencial):
    TURN_URLS=turn:turn.seudominio.com.br:3478,turns:turn.seudominio.com.br:5349
    TURN_SECRET=...              # coturn com "use-auth-secret" (recomendado; é o do docker-compose)
  ou
    TURN_USERNAME=... / TURN_CREDENTIAL=...   # usuário fixo (ex.: provedor como Metered/Twilio)

Com TURN_SECRET as credenciais são temporárias (padrão "TURN REST API"): valem
poucas horas e só são entregues a quem entrou numa consulta válida.
"""
import base64
import hashlib
import hmac
import os
import time

CREDENTIAL_TTL_S = 4 * 60 * 60


def _split(value: str) -> list[str]:
    return [u.strip() for u in value.split(",") if u.strip()]


def ice_servers(user_label: str = "teleconsult") -> list[dict]:
    servers: list[dict] = [{"urls": _split(os.getenv("STUN_URLS", "stun:stun.l.google.com:19302"))}]
    turn_urls = _split(os.getenv("TURN_URLS", ""))
    if not turn_urls:
        return servers
    secret = os.getenv("TURN_SECRET", "")
    if secret:
        username = f"{int(time.time()) + CREDENTIAL_TTL_S}:{user_label}"
        credential = base64.b64encode(hmac.new(secret.encode(), username.encode(), hashlib.sha1).digest()).decode()
        servers.append({"urls": turn_urls, "username": username, "credential": credential})
    elif os.getenv("TURN_USERNAME"):
        servers.append({"urls": turn_urls, "username": os.getenv("TURN_USERNAME"), "credential": os.getenv("TURN_CREDENTIAL", "")})
    return servers
