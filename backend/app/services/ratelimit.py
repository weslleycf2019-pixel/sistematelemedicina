"""
Limite de tentativas (contra quem tenta adivinhar senhas ou códigos).

Guarda os horários das tentativas em memória, por chave (ex.: "login:<ip>:<email>").
Funciona com um processo do back-end, que é como ele roda (inclusive no Docker).
Se um dia rodar com vários processos, troque por um contador no Redis.
"""
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request


class RateLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, window: float, now: float) -> deque[float]:
        hits = self._hits[key]
        while hits and hits[0] <= now - window:
            hits.popleft()
        return hits

    def check(self, key: str, limit: int, window_s: int, message: str) -> None:
        """Lança 429 se a chave já atingiu `limit` tentativas na janela (não conta a atual)."""
        now = time.monotonic()
        with self._lock:
            hits = self._prune(key, window_s, now)
            if len(hits) >= limit:
                wait = int(hits[0] + window_s - now) + 1
                minutes = max(1, round(wait / 60))
                raise HTTPException(429, f"{message} Tente novamente em {minutes} min.", headers={"Retry-After": str(wait)})

    def hit(self, key: str) -> None:
        with self._lock:
            self._hits[key].append(time.monotonic())

    def reset(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = RateLimiter()


def client_ip(request: Request) -> str:
    # Atrás do proxy (Caddy no Docker) o IP real vem no X-Forwarded-For. Usamos o ÚLTIMO
    # valor, que é o acrescentado pelo nosso proxy; os anteriores podem ser forjados pelo cliente.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "?"
