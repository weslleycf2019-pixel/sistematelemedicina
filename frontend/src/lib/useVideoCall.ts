/**
 * Videochamada com WebRTC.
 *
 * 1. Pede acesso à câmera/microfone (getUserMedia). Se for negado, a tela
 *    mostra um avatar no lugar do vídeo, como no protótipo.
 * 2. Conecta no WebSocket /ws/consultation/<id> (a "sinalização").
 * 3. Quando os dois estão na sala, o MÉDICO cria a "offer"; o PACIENTE
 *    responde com a "answer"; ambos trocam "ICE candidates" (rotas de rede).
 * 4. A partir daí áudio e vídeo vão direto de um navegador para o outro.
 */
import { useCallback, useEffect, useRef, useState } from "react";

type Role = "doctor" | "patient";
type Msg = { type: string; [k: string]: unknown };

// Usado só até o servidor mandar a lista real (mensagem "ice-servers", com o TURN quando configurado).
const DEFAULT_ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export function useVideoCall({ consultationId, query, role, connectPeer = true, onMessage }: {
  consultationId: number | null; query: string; role: Role; connectPeer?: boolean; onMessage?: (m: Msg) => void;
}) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [peerPresent, setPeerPresent] = useState(false);
  const [connected, setConnected] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [remoteMedia, setRemoteMedia] = useState({ mic: true, cam: true });

  const ws = useRef<WebSocket | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const iceServers = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const other: Role = role === "doctor" ? "patient" : "doctor";

  const send = useCallback((m: Msg) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  }, []);

  const closePeer = useCallback(() => {
    pc.current?.close();
    pc.current = null;
    setRemoteStream(null);
    setConnected(false);
  }, []);

  const createPeer = useCallback(() => {
    closePeer();
    const peer = new RTCPeerConnection({ iceServers: iceServers.current });
    stream.current?.getTracks().forEach((t) => peer.addTrack(t, stream.current!));
    peer.ontrack = (e) => setRemoteStream(e.streams[0]);
    peer.onicecandidate = (e) => e.candidate && send({ type: "ice", candidate: e.candidate.toJSON() });
    peer.onconnectionstatechange = () => setConnected(peer.connectionState === "connected");
    pc.current = peer;
    return peer;
  }, [closePeer, send]);

  const startOffer = useCallback(async () => {
    const peer = createPeer();
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    send({ type: "offer", sdp: offer });
  }, [createPeer, send]);

  useEffect(() => {
    if (consultationId == null) return;
    let cancelled = false;

    (async () => {
      try {
        stream.current = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (cancelled) return stream.current.getTracks().forEach((t) => t.stop());
        setLocalStream(stream.current);
      } catch {
        setMediaError(true); // sem câmera/permissão: segue só com a sinalização
      }
      if (cancelled) return;

      const proto = location.protocol === "https:" ? "wss" : "ws";
      const socket = new WebSocket(`${proto}://${location.host}/ws/consultation/${consultationId}?${query}`);
      ws.current = socket;

      socket.onmessage = async (event) => {
        const m: Msg = JSON.parse(event.data);
        if (m.type === "ice-servers") {
          iceServers.current = m.servers as RTCIceServer[];
          return;
        }
        onMessageRef.current?.(m);
        if (m.type === "room-state") {
          const present = (m.peers as string[]).includes(other);
          setPeerPresent(present);
          if (present && role === "doctor" && connectPeer) await startOffer();
        } else if (m.type === "peer-joined" && m.role === other) {
          setPeerPresent(true);
          if (role === "doctor" && connectPeer) await startOffer();
        } else if (m.type === "peer-left" && m.role === other) {
          setPeerPresent(false);
          closePeer();
        } else if (m.type === "offer" && role === "patient" && connectPeer) {
          const peer = createPeer();
          await peer.setRemoteDescription(m.sdp as RTCSessionDescriptionInit);
          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);
          send({ type: "answer", sdp: answer });
        } else if (m.type === "answer" && pc.current) {
          await pc.current.setRemoteDescription(m.sdp as RTCSessionDescriptionInit);
        } else if (m.type === "ice" && pc.current) {
          try { await pc.current.addIceCandidate(m.candidate as RTCIceCandidateInit); } catch { /* candidato atrasado */ }
        } else if (m.type === "media-state") {
          setRemoteMedia({ mic: Boolean(m.mic), cam: Boolean(m.cam) });
        }
      };
    })();

    return () => {
      cancelled = true;
      ws.current?.close();
      ws.current = null;
      closePeer();
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [consultationId, query, role, other, connectPeer, startOffer, createPeer, closePeer, send]);

  const toggleMic = () => {
    const next = !mic;
    stream.current?.getAudioTracks().forEach((t) => (t.enabled = next));
    setMic(next);
    send({ type: "media-state", mic: next, cam });
  };
  const toggleCam = () => {
    const next = !cam;
    stream.current?.getVideoTracks().forEach((t) => (t.enabled = next));
    setCam(next);
    send({ type: "media-state", mic, cam: next });
  };

  return { localStream, remoteStream, peerPresent, connected, mediaError, mic, cam, remoteMedia, toggleMic, toggleCam, send };
}
