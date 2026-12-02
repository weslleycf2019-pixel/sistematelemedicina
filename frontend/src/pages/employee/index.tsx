/**
 * Área do Funcionário (mobile-first): acesso por email/CPF + código de 6 dígitos,
 * lista de exames, documentos (ASO, receitas, laudos) e prontuário.
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowLeft, Calendar, ChevronDown, ChevronRight, ClipboardList, Download, FileText, Heart, Info, Mail, Smartphone } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DemoLoginButton } from "../../components/DemoLogin";
import { Badge, BTN, Card, fs, Loader, Logo, R, RC, RESULT_VARIANT, TYPE_VARIANT } from "../../components/ui";
import { api, downloadUrl, setToken } from "../../lib/api";
import { logout } from "../../lib/auth";
import { useApi } from "../../lib/hooks";

const IDENT_KEY = "tc_employee_identifier";

export function Access() {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return setError("Informe seu email ou CPF");
    setBusy(true);
    try {
      const r = await api().post<{ sent_to: string; dev_code?: string }>("/api/auth/employee/request-code", { identifier: value.trim() });
      sessionStorage.setItem(IDENT_KEY, value.trim());
      sessionStorage.setItem("tc_employee_sent_to", r.sent_to);
      if (r.dev_code) sessionStorage.setItem("tc_employee_dev_code", r.dev_code);
      navigate("/employee/verify");
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen flex flex-col items-center bg-card px-4 pt-12 pb-8">
      <Logo className="mb-8" />
      <div className="w-full max-w-[420px]">
        <h1 className="text-center mb-1">Área do Funcionário</h1>
        <p className="text-center text-text-secondary mb-8" style={fs("sm")}>Acesse seu histórico de exames e documentos</p>
        <Card className="p-6">
          <div className="flex justify-center mb-6">
            <div className={`w-[120px] h-[100px] bg-primary-subtle flex items-center justify-center gap-2 ${RC}`}>
              <Smartphone className="w-8 h-8 text-primary" strokeWidth={1.5} /><Heart className="w-5 h-5 text-primary" strokeWidth={1.5} />
            </div>
          </div>
          <h3 className="mb-1">Informe seu email ou CPF</h3>
          <p className="text-text-muted mb-4" style={fs("xs")}>Use o mesmo email ou CPF cadastrado pela sua empresa.</p>
          <form onSubmit={submit}>
            <div className="relative mb-4">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" strokeWidth={1.5} />
              <input value={value} onChange={(e) => { setValue(e.target.value); setError(""); }} placeholder="email@empresa.com ou 000.000.000-00"
                className={`w-full h-12 pl-10 pr-4 bg-input-background border focus:outline-none transition-colors ${R} ${error ? "border-destructive" : "border-input focus:border-primary"}`} />
            </div>
            {error && <p className="text-destructive -mt-3 mb-3" style={fs("xs")}>{error}</p>}
            <button type="submit" disabled={busy} className={`${BTN.primary} w-full h-12`} style={fs("base")}>{busy ? "Enviando..." : "Enviar código"}</button>
          </form>
          <p className="text-center text-text-muted mt-4" style={fs("xs")}>O acesso é automático após seu primeiro exame.</p>
          <DemoLoginButton portal="employee" />
        </Card>
      </div>
    </div>
  );
}

export function Verify() {
  const navigate = useNavigate();
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [error, setError] = useState("");
  const [left, setLeft] = useState(58);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const identifier = sessionStorage.getItem(IDENT_KEY);
  const devCode = sessionStorage.getItem("tc_employee_dev_code");

  useEffect(() => { if (!identifier) navigate("/employee"); refs.current[0]?.focus(); }, [identifier, navigate]);
  useEffect(() => { if (left > 0) { const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); } }, [left]);

  const verify = async (code: string) => {
    try {
      const r = await api().post<{ access_token: string }>("/api/auth/employee/verify", { identifier, code });
      setToken("employee", r.access_token);
      sessionStorage.removeItem("tc_employee_dev_code");
      navigate("/employee/dashboard");
    } catch (e) {
      setError((e as Error).message);
      setDigits(["", "", "", "", "", ""]);
      refs.current[0]?.focus();
    }
  };
  const change = (i: number, v: string) => {
    if (!/^\d*$/.test(v)) return;
    const next = [...digits];
    if (v.length > 1) { v.slice(0, 6).split("").forEach((c, j) => { if (i + j < 6) next[i + j] = c; }); } else next[i] = v;
    setDigits(next);
    setError("");
    if (v && i < 5) refs.current[Math.min(i + v.length, 5)]?.focus();
    if (next.every((d) => d)) verify(next.join(""));
  };
  const key = (i: number, e: KeyboardEvent) => { if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus(); };
  const resend = async () => {
    const r = await api().post<{ dev_code?: string }>("/api/auth/employee/request-code", { identifier });
    if (r.dev_code) sessionStorage.setItem("tc_employee_dev_code", r.dev_code);
    setLeft(58);
  };

  return (
    <div className="min-h-screen flex flex-col items-center bg-card px-4 pt-8">
      <div className="w-full max-w-[420px]">
        <button onClick={() => navigate("/employee")} className="mb-6 text-text-secondary hover:text-foreground"><ArrowLeft className="w-5 h-5" /></button>
        <h2 className="text-center mb-2">Verifique seu email</h2>
        <p className="text-center text-text-secondary mb-8" style={fs("sm")}>Enviamos um código de 6 dígitos para <span className="text-primary">{sessionStorage.getItem("tc_employee_sent_to")}</span></p>
        <div className="flex justify-center gap-2 mb-4">
          {digits.map((d, i) => (
            <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" maxLength={6} value={d} onChange={(e) => change(i, e.target.value)} onKeyDown={(e) => key(i, e)}
              className={`w-11 h-[52px] text-center bg-input-background border focus:outline-none ${R} ${error ? "border-destructive" : "border-input focus:border-primary"}`} style={fs("h1", "semibold")} />
          ))}
        </div>
        {error && <p className="text-center text-destructive mb-2" style={fs("sm")}>{error}</p>}
        <p className="text-center mb-2">{left > 0 ? <span className="text-text-muted" style={fs("sm")}>Reenviar código em 0:{String(left).padStart(2, "0")}</span>
          : <button onClick={resend} className="text-primary hover:underline" style={fs("sm", "normal")}>Reenviar código</button>}</p>
        <p className="text-center text-text-muted" style={fs("xs")}>O código expira em 10 minutos</p>
        {devCode && <p className={`mt-6 p-3 text-center bg-info/10 border border-info/20 text-info ${R}`} style={fs("xs")}>Modo DEV (sem servidor de email): seu código é <strong>{devCode}</strong></p>}
      </div>
    </div>
  );
}

function MobileHeader({ title, back }: { title: string; back: string }) {
  const navigate = useNavigate();
  return (
    <div className="sticky top-0 z-20 h-14 bg-card border-b border-border flex items-center px-4 gap-3">
      <button onClick={() => navigate(back)} className="text-text-secondary hover:text-foreground"><ArrowLeft className="w-5 h-5" /></button>
      <span className="flex-1 text-center" style={fs("sm", "medium")}>{title}</span>
      <div className="w-5" />
    </div>
  );
}

type Dash = {
  first_name: string; initials: string; exames: number; documentos: number;
  next: { id: number; tipo: string; medico: string; label: string; token: string } | null;
  history: { date: string; type: string; doctor: string; company: string; duration: string; result: string; aso_id: number | null }[];
};

export function Dashboard() {
  const navigate = useNavigate();
  const state = useApi<Dash>("employee", "/api/employee/dashboard");
  return (
    <div className="min-h-screen bg-background">
      <div className="sticky top-0 z-20 h-14 bg-card border-b border-border flex items-center justify-between px-4">
        <Logo variant="compact" />
        <span style={fs("sm", "medium")}>Meus Exames</span>
        <button onClick={() => logout("employee")} title="Sair" className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
          <span style={{ ...fs("xs", "semibold"), color: "var(--primary-foreground)" }}>{state.data?.initials}</span>
        </button>
      </div>
      <div className="max-w-[480px] mx-auto px-4 py-5">
        <Loader state={state}>{(d) => (
          <>
            <h1 className="mb-1">Olá, {d.first_name}</h1>
            <p className="text-text-secondary mb-5" style={fs("sm")}>Veja seus exames e documentos</p>
            <div className="grid grid-cols-2 gap-3 mb-5">
              <Card className="p-4 text-center"><p className="text-primary" style={fs("h1", "bold")}>{d.exames}</p><p className="text-text-muted" style={fs("xs")}>Exames</p></Card>
              <Card className="p-4 text-center"><p className="text-primary" style={fs("h1", "bold")}>{d.documentos}</p><p className="text-text-muted" style={fs("xs")}>Documentos</p></Card>
            </div>
            {d.next && (
              <Card className="border-l-4 border-l-primary p-4 mb-5">
                <div className="flex items-center justify-between mb-2"><Badge variant={TYPE_VARIANT[d.next.tipo]}>{d.next.tipo}</Badge><span className="text-text-secondary" style={fs("xs")}>{d.next.medico}</span></div>
                <div className="flex items-center gap-2 text-text-secondary mb-3" style={fs("sm")}><Calendar className="w-4 h-4" /><span>{d.next.label}</span></div>
                <button onClick={() => navigate(`/consultation/${d.next!.token}`)} className={`${BTN.primary} w-full h-11`}>Entrar na consulta</button>
              </Card>
            )}
            <div className="flex items-center justify-between mb-3">
              <h3>Histórico</h3>
              <div className="flex items-center gap-3">
                <button onClick={() => navigate("/employee/medical-records")} className="text-primary" style={fs("sm", "normal")}><ClipboardList className="w-3.5 h-3.5 inline mr-0.5" /> Prontuário</button>
                <button onClick={() => navigate("/employee/documents")} className="text-primary" style={fs("sm", "normal")}>Documentos <ChevronRight className="w-3.5 h-3.5 inline" /></button>
              </div>
            </div>
            <div className="space-y-3">
              {d.history.length === 0 && <Card className="p-6 text-center text-text-muted" style={fs("sm")}>Nenhum exame realizado ainda</Card>}
              {d.history.map((h, i) => (
                <Card key={i} className="p-4">
                  <div className="flex items-center justify-between mb-2"><span className="text-text-secondary" style={fs("sm")}>{h.date}</span><Badge variant={RESULT_VARIANT[h.result]}>{h.result}</Badge></div>
                  <div className="flex items-center gap-2 mb-1"><Badge variant={TYPE_VARIANT[h.type]}>{h.type}</Badge><span className="text-text-secondary" style={fs("xs")}>{h.doctor} · {h.company}</span></div>
                  <p className="text-text-muted mb-2" style={fs("xs")}>Duração: {h.duration}</p>
                  {h.aso_id && <a href={downloadUrl(`/api/asos/${h.aso_id}/pdf`, "employee")} className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary-subtle text-primary rounded-full" style={fs("xs", "medium")}><Download className="w-3 h-3" /> Baixar ASO</a>}
                </Card>
              ))}
            </div>
          </>
        )}</Loader>
      </div>
    </div>
  );
}

type Doc = { id: number; kind: "aso" | "document"; name: string; doctor: string; date: string; size: string; type: string; expired: boolean };
const DOC_TABS = ["Todos", "ASOs", "Receitas", "Laudos"];

export function Documents() {
  const [tab, setTab] = useState("Todos");
  const state = useApi<Doc[]>("employee", "/api/employee/documents");
  return (
    <div className="min-h-screen bg-background">
      <MobileHeader title="Meus Documentos" back="/employee/dashboard" />
      <div className="max-w-[480px] mx-auto px-4 py-5">
        <div className="flex gap-2 mb-5 overflow-x-auto">
          {DOC_TABS.map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`h-8 px-3 flex-shrink-0 rounded-full ${tab === t ? "bg-primary text-primary-foreground" : "bg-card border border-border text-text-secondary"}`} style={fs("xs", "medium")}>{t}</button>
          ))}
        </div>
        <Loader state={state}>{(docs) => {
          const list = tab === "Todos" ? docs : docs.filter((d) => d.type === tab);
          return (
            <div className="space-y-3">
              {list.length === 0 && <Card className="p-6 text-center text-text-muted" style={fs("sm")}>Nenhum documento</Card>}
              {list.map((d) => (
                <Card key={`${d.kind}-${d.id}`} className="p-4 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary-subtle flex items-center justify-center flex-shrink-0"><FileText className="w-5 h-5 text-primary" strokeWidth={1.5} /></div>
                  <div className="flex-1 min-w-0">
                    <p className="truncate" style={fs("sm", "medium")}>{d.name}</p>
                    <p className="text-text-muted" style={fs("xs")}>{d.doctor} · {d.date} · {d.size}</p>
                    {d.expired && <p className="text-destructive" style={fs("xs")}>Expirado</p>}
                  </div>
                  {d.expired ? <span className="text-primary" style={fs("xs")}>Solicitar ao RH</span> : (
                    <a href={downloadUrl(d.kind === "aso" ? `/api/asos/${d.id}/pdf` : `/api/documents/${d.id}/download`, "employee")}
                      className="w-10 h-10 rounded-full bg-primary-subtle flex items-center justify-center text-primary hover:bg-primary-subtle/80"><Download className="w-4 h-4" /></a>
                  )}
                </Card>
              ))}
            </div>
          );
        }}</Loader>
      </div>
    </div>
  );
}

type RecordItem = { date: string; doctor: string; type: string; queixa: string; exameFisico: string; hipotese: string; conduta: string; vitals: Record<string, string> };

export function MedicalRecords() {
  const [open, setOpen] = useState<Set<number>>(new Set([0]));
  const state = useApi<RecordItem[]>("employee", "/api/employee/records");
  const toggle = (i: number) => setOpen((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });
  return (
    <div className="min-h-screen bg-background">
      <MobileHeader title="Meu Prontuário" back="/employee/dashboard" />
      <div className="max-w-[480px] mx-auto px-4 py-5">
        <div className={`p-3 bg-info/10 border border-info/20 flex items-start gap-2 mb-5 ${R}`}>
          <Info className="w-4 h-4 text-info flex-shrink-0 mt-0.5" /><p className="text-info" style={fs("sm")}>Seu prontuário é sigiloso. Apenas você e seus médicos têm acesso.</p>
        </div>
        <Loader state={state}>{(items) => (
          <div className="space-y-3">
            {items.length === 0 && <Card className="p-6 text-center text-text-muted" style={fs("sm")}>Nenhum registro</Card>}
            {items.map((r, i) => (
              <Card key={i} className="overflow-hidden">
                <button onClick={() => toggle(i)} className="w-full p-4 flex items-center justify-between text-left hover:bg-surface-hover">
                  <div>
                    <div className="flex items-center gap-2 mb-1"><span style={fs("sm", "medium")}>{r.date}</span><Badge variant={TYPE_VARIANT[r.type]}>{r.type}</Badge></div>
                    <p className="text-text-secondary" style={fs("xs", "normal")}>{r.doctor}</p>
                  </div>
                  {open.has(i) ? <ChevronDown className="w-5 h-5 text-text-muted" /> : <ChevronRight className="w-5 h-5 text-text-muted" />}
                </button>
                {open.has(i) && (
                  <div className="px-4 pb-4 space-y-3 border-t border-border pt-3">
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(r.vitals).map(([k, v]) => <span key={k} className={`px-2 py-1 bg-surface-hover text-text-secondary ${R}`} style={fs("xs", "medium")}>{k.toUpperCase()}: {v}</span>)}
                    </div>
                    {[{ t: "Queixa Principal", c: r.queixa }, { t: "Exame Físico", c: r.exameFisico }, { t: "Hipótese Diagnóstica", c: r.hipotese }, { t: "Conduta", c: r.conduta }].map((s) => (
                      <div key={s.t}><p className="text-text-secondary mb-0.5" style={fs("xs", "semibold")}>{s.t}</p><p style={fs("sm")}>{s.c}</p></div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}</Loader>
      </div>
    </div>
  );
}
