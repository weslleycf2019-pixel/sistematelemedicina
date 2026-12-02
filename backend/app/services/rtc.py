"""
Sinalização da videochamada (WebRTC).

COMO FUNCIONA A VIDEOCHAMADA
----------------------------
O vídeo e o áudio NÃO passam pelo nosso servidor: eles vão direto de um
navegador para o outro (peer-to-peer) usando WebRTC. Mas, para se
"encontrarem", os dois navegadores precisam trocar algumas mensagens
iniciais (offer, answer e ICE candidates). Esse "correio" é a sinalização,
e é feito aqui via WebSocket:

    médico ──ws──▶ [sala da consulta 42] ◀──ws── funcionário

Cada consulta tem uma sala. Toda mensagem que chega de um lado é
repassada para o outro. A sala também avisa quem entrou/saiu, o que
alimenta a "Sala de Espera" (médico vê que o paciente chegou e o
paciente vê "Dr. Fulano entrou na sala").
"""
import asyncio
from collections import defaultdict

from fastapi import WebSocket


class RoomManager:
    def __init__(self) -> None:
        # rooms[consulta_id][papel] = websocket   (papel: "doctor" ou "patient")
        self.rooms: dict[int, dict[str, WebSocket]] = defaultdict(dict)
        self.lock = asyncio.Lock()

    async def join(self, room: int, role: str, ws: WebSocket) -> None:
        async with self.lock:
            old = self.rooms[room].get(role)
            self.rooms[room][role] = ws
        if old is not None:  # mesma pessoa abriu em outra aba: derruba a conexão antiga
            try:
                await old.close(code=4000)
            except RuntimeError:
                pass
        await self.send(room, role, {"type": "room-state", "peers": self.peers(room)})
        await self.broadcast(room, {"type": "peer-joined", "role": role}, exclude=role)

    async def leave(self, room: int, role: str, ws: WebSocket) -> None:
        async with self.lock:
            # Se a pessoa já reconectou (outra aba/página), a conexão antiga não é mais a "oficial".
            if self.rooms.get(room, {}).get(role) is not ws:
                return
            del self.rooms[room][role]
            if not self.rooms[room]:
                del self.rooms[room]
        await self.broadcast(room, {"type": "peer-left", "role": role})

    def peers(self, room: int) -> list[str]:
        return list(self.rooms.get(room, {}).keys())

    def is_present(self, room: int, role: str) -> bool:
        return role in self.rooms.get(room, {})

    async def send(self, room: int, role: str, message: dict) -> None:
        ws = self.rooms.get(room, {}).get(role)
        if ws is not None:
            try:
                await ws.send_json(message)
            except RuntimeError:
                pass

    async def broadcast(self, room: int, message: dict, exclude: str | None = None) -> None:
        for role in list(self.rooms.get(room, {}).keys()):
            if role != exclude:
                await self.send(room, role, message)


rooms = RoomManager()
