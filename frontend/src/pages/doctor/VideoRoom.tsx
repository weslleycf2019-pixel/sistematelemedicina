/** Videochamada do médico: vídeo do paciente, câmera própria, controles e painel "Ferramentas". */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, FileText, MessageSquare, Mic, MicOff, MonitorUp, PhoneOff, Signal, Upload, User, Video, VideoOff, X } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { VideoTile } from "../../components/VideoTile";
import { fs, initials, Spinner } from "../../components/ui";
import { api, getToken } from "../../lib/api";
import { useApi, useSeconds, useToast } from "../../lib/hooks";
import { useVideoCall } from "../../lib/useVideoCall";
import type { ConsultDetail } from "./Dashboard";

const TABS = ["Paciente", "Prontuário", "Histórico", "Exames", "Documentos"];
const FIELD = "w-full mt-1 bg-video-bg border border-video-control text-video-text placeholder:text-video-text-muted focus:border-primary-light focus:outline-none rounded-[var(--radius)]";
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export function VideoRoom() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const state = useApi<ConsultDetail>("doctor", `/api/doctor/consultations/${id}`);
  const [panel, setPanel] = useState(true);
  const [tab, setTab] = useState(1);
  const [controls, setControls] = useState(true);
  const [record, setRecord] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<ConsultDetail["documents"]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const started = useRef(false);
  const query = useMemo(() => `token=${getToken("doctor")}`, []);
  const call = useVideoCall({ consultationId: id ? Number(id) : null, query, role: "doctor" });
  const seconds = useSeconds(call.peerPresent);

  useEffect(() => {
    if (state.data) { setRecord(state.data.consultation.record ?? {}); setDocs(state.data.documents); }
  }, [state.data]);

  // Quando o paciente entra, a consulta passa para "Em andamento".
  useEffect(() => {
    if (call.peerPresent && !started.current) {
      started.current = true;
      api("doctor").post(`/api/doctor/consultations/${id}/start`).catch((e) => toast(e.message, "error"));
    }
  }, [call.peerPresent, id, toast]);

  // Salvamento automático do prontuário (1,5s após parar de digitar).
  useEffect(() => {
    if (!state.data) return;
    const t = setTimeout(() => api("doctor").put(`/api/doctor/consultations/${id}/record`, record).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [record, id, state.data]);

  // Controles somem após 4s sem mexer o mouse (como no protótipo).
  useEffect(() => {
    let t = setTimeout(() => setControls(false), 4000);
    const show = () => { setControls(true); clearTimeout(t); t = setTimeout(() => setControls(false), 4000); };
    window.addEventListener("mousemove", show);
    window.addEventListener("touchstart", show);
    return () => { clearTimeout(t); window.removeEventListener("mousemove", show); window.removeEventListener("touchstart", show); };
  }, []);

  const endCall = async () => {
    try {
      await api("doctor").put(`/api/doctor/consultations/${id}/record`, record);
      await api("doctor").post(`/api/doctor/consultations/${id}/finish`);
      navigate(`/doctor/post-consultation/${id}`);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const upload = async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", /laudo/i.test(file.name) ? "Laudos" : "Receitas");
    try {
      const doc = await api("doctor").upload<ConsultDetail["documents"][number]>(`/api/doctor/consultations/${id}/documents`, form);
      setDocs((d) => [...d, doc]);
      toast("Documento enviado ao paciente");
    } catch (e) { toast((e as Error).message, "error"); }
  };

  if (!state.data) return <div className="fixed inset-0 bg-video-bg flex items-center justify-center"><Spinner /></div>;
  const { consultation: c, patient } = state.data;
  const set = (k: string, v: string) => setRecord((r) => ({ ...r, [k]: v }));
  const area = (k: string, label: string) => (
    <div key={k}>
      <label style={{ ...fs("xs", "medium"), color: "var(--video-text-muted)" }}>{label}</label>
      <textarea value={record[k] ?? ""} onChange={(e) => set(k, e.target.value)} className={`${FIELD} h-16 p-2 resize-none`} style={fs("xs")} placeholder={`${label}...`} />
    </div>
  );
  const input = (k: string, label: string, placeholder: string) => (
    <div key={k}>
      <label style={{ ...fs("xs", "normal"), color: "var(--video-text-muted)" }}>{label}</label>
      <input value={record[k] ?? ""} onChange={(e) => set(k, e.target.value)} className={`${FIELD} h-8 px-2`} style={fs("xs")} placeholder={placeholder} />
    </div>
  );
  const round = (on: boolean) => `w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors ${on ? "bg-video-control hover:bg-video-control-hover" : "bg-destructive hover:bg-destructive/80"}`;

  return (
    <div className="fixed inset-0 bg-video-bg flex">
      <div className="flex-1 relative">
        <div className="absolute inset-0 flex items-center justify-center">
          {call.peerPresent ? (
            <VideoTile stream={call.remoteStream} show={call.remoteMedia.cam} className="w-full h-full"
              fallback={
                <div className="w-full h-full flex items-center justify-center" style={{ background: "linear-gradient(to bottom right, var(--video-surface), var(--video-bg))" }}>
                  <div className="text-center">
                    <div className="w-20 h-20 rounded-full bg-video-control flex items-center justify-center mx-auto mb-3"><User className="w-10 h-10 text-video-text-muted" strokeWidth={1.5} /></div>
                    <p style={{ ...fs("h2", "medium"), color: "var(--video-text)" }}>{c.func}</p>
                    <p style={{ ...fs("sm"), color: "var(--video-text-muted)" }}>{call.remoteMedia.cam ? "Conectando vídeo..." : "Câmera desligada"}</p>
                  </div>
                </div>} />
          ) : (
            <div className="text-center">
              <div className="flex gap-1 justify-center mb-3">{[0, 1, 2].map((i) => <div key={i} className="w-3 h-3 rounded-full bg-video-text-muted" style={{ animation: `dotPulse 1.5s ease-in-out ${i * 0.3}s infinite` }} />)}</div>
              <p style={{ ...fs("h3"), color: "var(--video-text)" }}>Aguardando paciente...</p>
              <p className="mt-1" style={{ ...fs("xs"), color: "var(--video-text-muted)" }}>Link do paciente: {location.origin}/consultation/{c.token ?? "…"}</p>
            </div>
          )}
        </div>
        <div className="absolute bottom-24 right-4 w-[200px] h-[150px] rounded-lg bg-video-surface border border-video-control overflow-hidden">
          <VideoTile stream={call.localStream} muted mirror show={call.cam} className="w-full h-full"
            fallback={<div className="w-full h-full flex items-center justify-center">{call.cam
              ? <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center"><span style={{ ...fs("sm", "semibold"), color: "var(--primary-foreground)" }}>{initials(c.medico)}</span></div>
              : <VideoOff className="w-6 h-6 text-video-text-muted" />}</div>} />
        </div>
        <div className={`absolute top-0 left-0 right-0 p-4 flex items-center justify-between transition-opacity duration-300 ${controls ? "opacity-100" : "opacity-0"}`}
          style={{ background: "linear-gradient(180deg, var(--video-overlay) 0%, transparent 100%)" }}>
          <div className="flex items-center gap-3">
            <button onClick={() => navigate("/doctor/dashboard")} className="p-2 rounded-md hover:bg-white/10 text-video-text"><ArrowLeft className="w-5 h-5" /></button>
            <span style={{ ...fs("sm", "medium"), color: "var(--video-text)" }}>Consulta com {c.func} · {c.tipo}</span>
          </div>
          <div className="flex items-center gap-4">
            <span style={{ ...fs("sm", "medium"), color: "var(--video-text)" }}>{mmss(seconds)}</span>
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-full" style={{ background: "rgba(0,0,0,0.3)" }}>
              <Signal className={`w-4 h-4 ${call.connected ? "text-success" : "text-warning"}`} />
              <span style={{ ...fs("xs"), color: "var(--video-text)" }}>{call.connected ? "Estável" : call.peerPresent ? "Conectando" : "Aguardando"}</span>
            </div>
          </div>
        </div>
        <div className={`absolute bottom-4 sm:bottom-8 left-1/2 -translate-x-1/2 transition-opacity duration-300 z-10 ${controls ? "opacity-100" : "opacity-0"}`}>
          <div className="flex items-center justify-center gap-2 sm:gap-3 px-4 sm:px-5 py-3 rounded-full" style={{ background: "var(--video-control-bar)", backdropFilter: "blur(8px)" }}>
            <button onClick={call.toggleMic} className={round(call.mic)}>{call.mic ? <Mic className="w-5 h-5 text-video-text" /> : <MicOff className="w-5 h-5 text-video-text" />}</button>
            <button onClick={call.toggleCam} className={round(call.cam)}>{call.cam ? <Video className="w-5 h-5 text-video-text" /> : <VideoOff className="w-5 h-5 text-video-text" />}</button>
            <button disabled className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-video-control opacity-50 flex items-center justify-center"><MonitorUp className="w-5 h-5 text-video-text-muted" /></button>
            <button onClick={endCall} title="Encerrar consulta" className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-destructive hover:bg-destructive/80 flex items-center justify-center"><PhoneOff className="w-6 h-6 text-video-text" /></button>
            <div className="w-px h-8 bg-video-control mx-1" />
            <button onClick={() => setPanel(!panel)} className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center transition-colors ${panel ? "bg-primary text-primary-foreground" : "bg-video-control text-video-text hover:bg-video-control-hover"}`}>
              <MessageSquare className="w-5 h-5" />
            </button>
          </div>
        </div>
        {call.mediaError && <div className="absolute top-16 left-4 px-3 py-1.5 rounded bg-warning/20 text-warning" style={fs("xs")}>Câmera/microfone indisponível — verifique as permissões do navegador.</div>}
      </div>

      {panel && (
        <div className="w-full sm:w-[380px] absolute sm:relative inset-0 sm:inset-auto bg-video-surface flex flex-col z-20 border-l border-video-control" style={{ animation: "slideIn 200ms ease-out" }}>
          <div className="flex items-center justify-between p-4 border-b border-video-control">
            <span style={{ ...fs("sm", "semibold"), color: "var(--video-text)" }}>Ferramentas</span>
            <button onClick={() => setPanel(false)} className="text-video-text-muted hover:text-video-text"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex border-b border-video-control">
            {TABS.map((t, i) => (
              <button key={t} onClick={() => setTab(i)} style={fs("xs", "medium")}
                className={`flex-1 h-10 border-b-2 transition-colors ${tab === i ? "text-primary-light border-primary-light" : "text-video-text-muted border-transparent hover:text-video-text"}`}>{t}</button>
            ))}
          </div>
          <div className="flex-1 p-4 overflow-y-auto">
            {tab === 0 && (
              <div className="space-y-2">
                {[{ l: "Nome", v: patient.name }, { l: "Idade", v: patient.idade }, { l: "Empresa", v: patient.empresa }, { l: "Cargo", v: patient.cargo },
                  { l: "Riscos", v: c.riscos.map((r) => r.name).join(", ") || "—" }].map((r) => (
                  <div key={r.l} className="flex justify-between gap-3 py-1 border-b border-video-control">
                    <span style={{ ...fs("xs"), color: "var(--video-text-muted)" }}>{r.l}</span><span className="text-right" style={{ ...fs("xs"), color: "var(--video-text)" }}>{r.v}</span>
                  </div>
                ))}
              </div>
            )}
            {tab === 1 && (
              <div className="space-y-3">
                {area("queixa", "Queixa principal")}{area("historia", "História clínica")}{area("antecedentes", "Antecedentes")}{area("exame_fisico", "Exame físico")}
                <div className="grid grid-cols-2 gap-2">{input("pa", "PA", "120/80")}{input("fc", "FC", "72")}{input("altura", "Altura (cm)", "165")}{input("peso", "Peso (kg)", "62")}</div>
                {input("cid", "Hipótese CID-10", "M54.5")}
                {area("conduta", "Conduta")}
                <p style={{ fontSize: 10, color: "var(--video-text-muted)" }}>Salvo automaticamente</p>
              </div>
            )}
            {tab === 2 && (
              <div className="space-y-3">
                {state.data.records.length === 0 && <p style={{ ...fs("xs"), color: "var(--video-text-muted)" }}>Sem consultas anteriores</p>}
                {state.data.records.map((r, i) => (
                  <div key={i} className="p-3 border border-video-control rounded-[var(--radius)]">
                    <div className="flex justify-between mb-1"><span style={{ ...fs("xs"), color: "var(--video-text)" }}>{r.date} · {r.type}</span><span style={{ ...fs("xs"), color: "var(--success)" }}>{r.result}</span></div>
                    <span style={{ ...fs("xs"), color: "var(--video-text-muted)" }}>{r.doctor}</span>
                  </div>
                ))}
              </div>
            )}
            {tab === 3 && (
              <div className="space-y-2">
                {state.data.exams.map((x) => (
                  <div key={x.name} className="flex items-center justify-between p-2 border border-video-control rounded-[var(--radius)]">
                    <div><p style={{ ...fs("xs"), color: "var(--video-text)" }}>{x.name}</p><p style={{ fontSize: 10, color: "var(--video-text-muted)" }}>{x.status}</p></div>
                    {x.ok ? <Check className="w-4 h-4 text-success" /> : <X className="w-4 h-4 text-destructive" />}
                  </div>
                ))}
              </div>
            )}
            {tab === 4 && (
              <div className="space-y-3">
                <input ref={fileRef} type="file" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                <button onClick={() => fileRef.current?.click()} className="w-full h-10 border border-dashed border-video-control text-primary-light hover:border-primary-light flex items-center justify-center gap-2 rounded-[var(--radius)]" style={fs("sm")}>
                  <Upload className="w-4 h-4" /> Enviar documento
                </button>
                {docs.map((d) => (
                  <div key={d.id} className="flex items-center gap-3 p-3 border border-video-control rounded-[var(--radius)]">
                    <FileText className="w-4 h-4 text-primary-light" />
                    <div className="flex-1 min-w-0"><p className="truncate" style={{ ...fs("xs"), color: "var(--video-text)" }}>{d.name}</p><p style={{ fontSize: 10, color: "var(--video-text-muted)" }}>{d.kind} · {Math.max(1, Math.round(d.size / 1024))} KB</p></div>
                    <Check className="w-4 h-4 text-success" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
