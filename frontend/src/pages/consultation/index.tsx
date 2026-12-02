/**
 * Fluxo do paciente pelo magic link (sem login):
 *   Lobby (dados + teste de câmera + consentimento) → Sala de Espera → Vídeo → Encerrada.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, Check, CircleX, Clock, Download, FileText, Mic, MicOff, PhoneOff, User, Video, VideoOff } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { VideoTile } from "../../components/VideoTile";
import { Badge, BTN, Card, fs, Logo, R, RC, Spinner } from "../../components/ui";
import { api } from "../../lib/api";
import { useSeconds } from "../../lib/hooks";
import { useVideoCall } from "../../lib/useVideoCall";

type Info = {
  id: number; status: string; tipo: string; empresa: string; medico: string; medico_initials: string; especialidade: string;
  data: string; paciente: string; paciente_first: string; paciente_initials: string; consent: boolean; finished: boolean;
};

function useConsultationInfo() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    api().get<Info>(`/api/consultation/${token}`).then(setInfo).catch(() => navigate("/consultation/invalid", { replace: true }));
  }, [token, navigate]);
  return { token: token!, info };
}

const pill = (on: boolean) => `h-9 px-4 flex items-center gap-2 border rounded-full transition-colors ${on ? "bg-card border-border text-foreground" : "bg-destructive/10 border-destructive/30 text-destructive"}`;
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const CONSENT = (name: string) =>
  `Eu, ${name}, declaro que fui informado(a) sobre a realização desta teleconsulta e autorizo o atendimento médico por videoconferência, conforme Resolução CFM nº 2.314/2022. Autorizo também o tratamento dos meus dados de saúde conforme a LGPD (Lei Geral de Proteção de Dados). Estou ciente de que a teleconsulta será conduzida por meio de plataforma segura, com transmissão criptografada, e que o médico poderá solicitar exames complementares quando necessário. A presente autorização é válida para esta sessão específica e pode ser revogada a qualquer momento.`;

// ------------------------------------------------------------------ Lobby
export function Lobby() {
  const navigate = useNavigate();
  const { token, info } = useConsultationInfo();
  const [agree, setAgree] = useState(false);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Teste de equipamento: mostra a própria câmera antes de entrar.
  useEffect(() => {
    navigator.mediaDevices?.getUserMedia({ video: true, audio: true }).then((s) => { streamRef.current = s; setStream(s); }).catch(() => {});
    return () => streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);
  useEffect(() => { streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = mic)); }, [mic]);

  useEffect(() => { if (info?.finished) navigate(`/consultation/${token}/ended`, { replace: true }); }, [info, token, navigate]);
  if (!info) return <div className="min-h-screen flex items-center justify-center"><Spinner /></div>;

  const enter = async () => {
    await api().post(`/api/consultation/${token}/consent`);
    navigate(`/consultation/${token}/waiting`);
  };

  return (
    <div className="min-h-screen bg-card flex flex-col items-center px-4 py-8">
      <Logo variant="compact" className="mb-6" />
      <div className="w-full max-w-[420px] space-y-4">
        <Card className="p-5">
          <Badge variant="primary" className="mb-3">Teleconsulta</Badge>
          <p className="text-text-secondary mb-1" style={fs("sm")}>{info.tipo} — {info.empresa}</p>
          <p style={fs("sm", "medium")}>{info.medico} · {info.especialidade}</p>
          <div className="flex items-center gap-2 mt-2 text-text-secondary" style={fs("sm")}><Calendar className="w-4 h-4" /><span>{info.data}</span></div>
        </Card>
        <Card className="p-5">
          <h3 className="mb-3">Verificação de Equipamento</h3>
          <div className="flex justify-center gap-3">
            <button onClick={() => setMic(!mic)} className={pill(mic)} style={fs("sm", "normal")}>{mic ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}{mic ? "Mic ligado" : "Mic desligado"}</button>
            <button onClick={() => setCam(!cam)} className={pill(cam)} style={fs("sm", "normal")}>{cam ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}{cam ? "Câmera" : "Câmera off"}</button>
          </div>
        </Card>
        <div className={`bg-video-bg overflow-hidden aspect-[4/3] flex items-center justify-center ${RC}`}>
          <VideoTile stream={stream} muted mirror show={cam} className="w-full h-full" fallback={cam ? (
            <div className="w-full h-full flex items-center justify-center" style={{ background: "linear-gradient(to bottom right, var(--video-surface), var(--video-bg))" }}>
              <div className="w-16 h-16 rounded-full bg-video-control flex items-center justify-center"><span style={{ ...fs("h3", "semibold"), color: "var(--video-text-muted)" }}>{info.paciente_initials}</span></div>
            </div>
          ) : <div className="text-center"><VideoOff className="w-6 h-6 text-video-text-muted mx-auto mb-1" /><p style={{ ...fs("xs"), color: "var(--video-text-muted)" }}>Câmera desligada</p></div>} />
        </div>
        <Card className="p-5">
          <h3 className="mb-3">Termo de Consentimento</h3>
          <div className={`h-40 overflow-y-auto border border-border p-3 mb-4 ${R}`} style={fs("xs")}><p className="text-text-secondary leading-relaxed">{CONSENT(info.paciente)}</p></div>
          <label className="flex items-start gap-3 cursor-pointer" style={fs("sm", "normal")}>
            <input type="checkbox" checked={agree || info.consent} onChange={(e) => setAgree(e.target.checked)} className="w-5 h-5 mt-0.5 accent-primary flex-shrink-0" />
            Li e concordo com o Consentimento Informado e a Política de Privacidade
          </label>
        </Card>
        <button onClick={enter} disabled={!agree && !info.consent} className={`${BTN.primary} w-full h-12`} style={fs("base")}>Entrar na Sala de Espera</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Sala de espera
const TIPS = ["Sua consulta começará em breve", "O médico está finalizando outro atendimento", "Fique tranquilo, certifique-se de estar em um local silencioso"];

export function Waiting() {
  const navigate = useNavigate();
  const { token, info } = useConsultationInfo();
  const [arrived, setArrived] = useState(false);
  const seconds = useSeconds(!arrived);
  const query = useMemo(() => `magic=${token}`, [token]);
  const call = useVideoCall({
    consultationId: info?.id ?? null, query, role: "patient", connectPeer: false,
    onMessage: (m) => {
      if ((m.type === "room-state" && (m.peers as string[]).includes("doctor")) || (m.type === "peer-joined" && m.role === "doctor")) setArrived(true);
    },
  });
  useEffect(() => {
    if (!arrived) return;
    const t = setTimeout(() => navigate(`/consultation/${token}/video`), 2500);
    return () => clearTimeout(t);
  }, [arrived, navigate, token]);

  if (!info) return <div className="min-h-screen flex items-center justify-center"><Spinner /></div>;
  const minutes = Math.floor(seconds / 60);
  const long = seconds > 300;

  return (
    <div className="min-h-screen bg-card flex flex-col">
      <div className="h-14 flex items-center justify-between px-4 border-b border-border"><Logo variant="compact" /><span className="text-text-secondary" style={fs("sm")}>Sala de Espera</span></div>
      <div className="flex-1 flex flex-col items-center justify-center px-4 text-center">
        {arrived ? (
          <div className="flex flex-col items-center">
            <div className="w-12 h-12 rounded-full bg-success/10 flex items-center justify-center mb-4 animate-bounce"><Check className="w-6 h-6 text-success" /></div>
            <h2 className="mb-1">{info.medico} entrou na sala</h2>
            <p className="text-text-secondary" style={fs("sm")}>Conectando...</p>
            <div className="mt-3 w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            <div className="w-16 h-16 rounded-full bg-primary-subtle flex items-center justify-center mb-4"><span style={{ ...fs("h2", "semibold"), color: "var(--primary)" }}>{info.medico_initials}</span></div>
            <h2 className="mb-1">{info.medico}</h2>
            <p className="text-text-secondary mb-6" style={fs("sm")}>{info.especialidade}</p>
            <div className="flex gap-1.5 mb-4">{[0, 1, 2].map((i) => <div key={i} className="w-2.5 h-2.5 rounded-full bg-primary" style={{ animation: `dotPulse 1.5s ease-in-out ${i * 0.2}s infinite` }} />)}</div>
            <p className="text-primary mb-1" style={fs("sm", "medium")}>Aguardando o médico...</p>
            <p className="text-text-muted" style={fs("xs")}>Você será conectado automaticamente</p>
            {minutes >= 2 && <p className={`mt-4 ${long ? "text-warning" : "text-text-secondary"}`} style={fs("sm")}><Clock className="w-3.5 h-3.5 inline mr-1" />Você está esperando há {minutes} minutos</p>}
            {long ? (
              <div className={`mt-4 p-3 bg-warning/10 border border-warning/20 max-w-[320px] ${R}`}><p className="text-warning" style={fs("sm")}>O médico pode estar em outro atendimento. Se preferir, você pode sair e acessar o link novamente mais tarde.</p></div>
            ) : <p className="mt-4 text-text-muted" style={fs("xs")}>{TIPS[Math.floor(seconds / 15) % TIPS.length]}</p>}
          </>
        )}
      </div>
      <div className="flex justify-center mb-4">
        <div className="w-[120px] h-[90px] rounded-lg bg-video-bg border border-video-control overflow-hidden">
          <VideoTile stream={call.localStream} muted mirror show={call.cam} className="w-full h-full" fallback={
            <div className="w-full h-full flex items-center justify-center">{call.cam
              ? <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center"><span style={{ ...fs("xs"), color: "var(--primary-foreground)" }}>{info.paciente_initials}</span></div>
              : <VideoOff className="w-4 h-4 text-video-text-muted" />}</div>} />
        </div>
      </div>
      <p className="text-center text-text-muted mb-2" style={fs("xs")}>Sua câmera</p>
      <div className="pb-8 px-4 flex items-center justify-center gap-3">
        <button onClick={call.toggleMic} className={pill(call.mic)} style={fs("sm", "normal")}>{call.mic ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}{call.mic ? "Mic" : "Mudo"}</button>
        <button onClick={call.toggleCam} className={pill(call.cam)} style={fs("sm", "normal")}>{call.cam ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}Câmera</button>
        <button onClick={() => navigate("/")} className="text-destructive hover:underline" style={fs("sm", "normal")}>Sair da sala</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Vídeo (paciente)
export function PatientVideo() {
  const navigate = useNavigate();
  const { token, info } = useConsultationInfo();
  const [controls, setControls] = useState(true);
  const query = useMemo(() => `magic=${token}`, [token]);
  const call = useVideoCall({
    consultationId: info?.id ?? null, query, role: "patient",
    onMessage: (m) => { if (m.type === "call-ended") navigate(`/consultation/${token}/ended`); },
  });
  const seconds = useSeconds(call.peerPresent);

  useEffect(() => {
    let t = setTimeout(() => setControls(false), 4000);
    const show = () => { setControls(true); clearTimeout(t); t = setTimeout(() => setControls(false), 4000); };
    window.addEventListener("mousemove", show);
    window.addEventListener("touchstart", show);
    return () => { clearTimeout(t); window.removeEventListener("mousemove", show); window.removeEventListener("touchstart", show); };
  }, []);

  if (!info) return <div className="fixed inset-0 bg-video-bg flex items-center justify-center"><Spinner /></div>;
  const round = (on: boolean) => `w-11 h-11 rounded-full flex items-center justify-center ${on ? "bg-video-control hover:bg-video-control-hover" : "bg-destructive hover:bg-destructive/80"}`;

  return (
    <div className="fixed inset-0 bg-video-bg flex flex-col">
      <div className="flex-1 relative flex items-center justify-center">
        <VideoTile stream={call.remoteStream} show={call.peerPresent && call.remoteMedia.cam} className="w-full h-full" fallback={
          <div className="w-full h-full flex items-center justify-center" style={{ background: "linear-gradient(to bottom right, var(--video-surface), var(--video-bg))" }}>
            <div className="text-center">
              <div className="w-20 h-20 rounded-full bg-video-control flex items-center justify-center mx-auto mb-3"><User className="w-10 h-10 text-video-text-muted" strokeWidth={1.5} /></div>
              <p style={{ ...fs("h2", "medium"), color: "var(--video-text)" }}>{info.medico}</p>
              <p style={{ ...fs("sm"), color: "var(--video-text-muted)" }}>{!call.peerPresent ? "O médico saiu da sala — aguarde" : call.remoteMedia.cam ? "Conectando vídeo..." : "Câmera desligada"}</p>
            </div>
          </div>} />
        <div className="absolute top-4 right-4 w-[120px] h-[90px] rounded-lg bg-video-surface border border-video-control overflow-hidden">
          <VideoTile stream={call.localStream} muted mirror show={call.cam} className="w-full h-full" fallback={
            <div className="w-full h-full flex items-center justify-center">{call.cam
              ? <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center"><span style={{ ...fs("xs", "semibold"), color: "var(--primary-foreground)" }}>{info.paciente_initials}</span></div>
              : <VideoOff className="w-4 h-4 text-video-text-muted" />}</div>} />
        </div>
        <div className={`absolute top-0 left-0 right-0 p-4 flex items-center justify-between transition-opacity duration-300 ${controls ? "opacity-100" : "opacity-0"}`}
          style={{ background: "linear-gradient(180deg, var(--video-overlay) 0%, transparent 100%)" }}>
          <span style={{ ...fs("sm", "medium"), color: "var(--video-text)" }}>{info.medico}</span>
          <span className="mr-[136px]" style={{ ...fs("sm", "medium"), color: "var(--video-text)" }}>{mmss(seconds)}</span>
        </div>
      </div>
      <div className={`flex justify-center pt-3 transition-opacity duration-300 ${controls ? "opacity-100" : "opacity-0"}`} style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom, 1.5rem))" }}>
        <div className="flex items-center gap-4 px-6 py-3 rounded-full" style={{ background: "var(--video-control-bar)", backdropFilter: "blur(8px)" }}>
          <button onClick={call.toggleMic} className={round(call.mic)}>{call.mic ? <Mic className="w-5 h-5 text-video-text" /> : <MicOff className="w-5 h-5 text-video-text" />}</button>
          <button onClick={call.toggleCam} className={round(call.cam)}>{call.cam ? <Video className="w-5 h-5 text-video-text" /> : <VideoOff className="w-5 h-5 text-video-text" />}</button>
          <button onClick={() => navigate(`/consultation/${token}/ended`)} className="w-12 h-12 rounded-full bg-destructive hover:bg-destructive/80 flex items-center justify-center"><PhoneOff className="w-5 h-5 text-video-text" /></button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Encerrada
type Summary = { paciente_first: string; medico: string; duracao: string; aso_id: number | null; status: string; documents: { id: number; name: string; size: string }[] };

export function Ended() {
  const { token } = useParams();
  const [s, setS] = useState<Summary | null>(null);
  useEffect(() => {
    const load = () => api().get<Summary>(`/api/consultation/${token}/summary`).then(setS).catch(() => {});
    load();
    const t = setInterval(load, 10000); // o ASO aparece assim que o médico emitir
    return () => clearInterval(t);
  }, [token]);
  if (!s) return <div className="min-h-screen flex items-center justify-center"><Spinner /></div>;
  const magic = `magic=${token}`;
  return (
    <div className="min-h-screen bg-card flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-[420px] text-center">
        <div className="w-16 h-16 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-4"><Check className="w-8 h-8 text-success" /></div>
        <h1 className="mb-2">Consulta encerrada</h1>
        <p className="text-text-secondary mb-1" style={fs("base")}>Obrigado, {s.paciente_first}. Seu atendimento com {s.medico} foi finalizado.</p>
        <p className="text-text-muted mb-6" style={fs("sm")}>Duração: {s.duracao}</p>
        <Card className="p-5 text-left mb-6">
          <h3 className="mb-3">Seus Documentos</h3>
          <div className="space-y-2">
            {s.aso_id ? (
              <DocRow name="ASO — Atestado de Saúde Ocupacional" size="PDF" href={`/api/asos/${s.aso_id}/pdf?${magic}`} />
            ) : <p className="text-text-muted" style={fs("sm")}>O ASO ficará disponível aqui assim que o médico emiti-lo.</p>}
            {s.documents.map((d) => <DocRow key={d.id} name={d.name} size={d.size} href={`/api/documents/${d.id}/download?${magic}`} />)}
          </div>
        </Card>
        <button onClick={() => window.close()} className={`${BTN.ghost} px-6`}>Fechar</button>
      </div>
    </div>
  );
}

function DocRow({ name, size, href }: { name: string; size: string; href: string }) {
  return (
    <div className={`flex items-center gap-3 p-3 border border-border ${R}`}>
      <div className="w-10 h-10 rounded-lg bg-primary-subtle flex items-center justify-center flex-shrink-0"><FileText className="w-5 h-5 text-primary" strokeWidth={1.5} /></div>
      <div className="flex-1 min-w-0"><p className="truncate" style={fs("sm", "medium")}>{name}</p><p className="text-text-muted" style={fs("xs")}>{size}</p></div>
      <a href={href} className={`${BTN.primary} h-9 px-3`} style={fs("sm")}><Download className="w-3.5 h-3.5" /> Baixar</a>
    </div>
  );
}

export function Invalid() {
  return (
    <div className="min-h-screen bg-card flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-[420px] text-center">
        <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-4"><CircleX className="w-7 h-7 text-destructive" /></div>
        <h2 className="mb-2">Link inválido ou expirado</h2>
        <p className="text-text-secondary" style={fs("base")}>Entre em contato com o RH da sua empresa para obter um novo link de acesso.</p>
      </div>
    </div>
  );
}
