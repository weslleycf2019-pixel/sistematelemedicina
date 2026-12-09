import { useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, Filter, Download, FileText, User, Calendar, Video, X } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Avatar, Badge, BTN, Breadcrumb, Card, fs, InfoRows, Loader, Modal, R, RC, RESULT_VARIANT, ResultBadge, SearchInput,
  CONSULT_STATUSES, ConsultStatusBadge, consultStatus, Table, Td, Tr, TYPE_VARIANT,
} from "../../components/ui";
import { downloadUrl } from "../../lib/api";
import { useApi } from "../../lib/hooks";
import type { Consultation } from "../../lib/types";

type Today = Consultation & { time: string; label: string };
type Data = {
  today: Today[];
  waiting: (Consultation & { minutes: number })[];
  pending: { id: number; name: string; type: string; date: string }[];
  week: { agendadas: number; realizadas: number; noshow: number; asos: number };
};
const LABEL_COLOR: Record<string, string> = { Concluída: "text-success", Agora: "text-primary", "Em espera": "text-warning", "Em andamento": "text-success" };

export function Dashboard() {
  const navigate = useNavigate();
  const state = useApi<Data>("doctor", "/api/doctor/dashboard");
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  // Atualiza a cada 10s para a "Sala de Espera" mostrar quem acabou de chegar.
  useEffect(() => {
    const t = setInterval(state.reload, 10000);
    return () => clearInterval(t);
  }, [state.reload]);

  return (
    <Loader state={state}>{(d) => {
      const waiting = d.waiting[0];
      return (
        <div>
          <div className="mb-8">
            <h1 style={fs("display", "bold")}>Agenda do Dia</h1>
            <p className="text-text-secondary capitalize" style={fs("sm")}>{today}</p>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
            <div className="xl:col-span-3">
              <h3 className="mb-4">Consultas de Hoje</h3>
              {d.today.length === 0 && <Card className="p-8 text-center text-text-muted" style={fs("sm")}>Nenhuma consulta agendada para hoje</Card>}
              <div className="space-y-3">
                {d.today.map((c) => {
                  const done = c.label === "Concluída";
                  const now = c.label === "Agora";
                  const waitingNow = c.status === "Em espera";
                  const canEnter = now || waitingNow || c.status === "Em andamento";
                  return (
                    <div key={c.id} className={`bg-card border p-4 transition-all ${RC} ${now ? "border-primary" : waitingNow ? "border-warning" : "border-border"} ${done || ["Cancelada", "No-show"].includes(c.status) ? "opacity-60" : ""}`}>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-4">
                          <div className="text-text-muted w-32 flex-shrink-0" style={fs("sm")}><Clock className="w-4 h-4 inline mr-1" strokeWidth={1.5} />{c.time}</div>
                          <div><h3>{c.func}</h3><p className="text-text-secondary" style={fs("sm")}>{c.empresa}</p></div>
                          <Badge variant={TYPE_VARIANT[c.tipo]}>{c.tipo}</Badge>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={LABEL_COLOR[c.label] ?? "text-text-muted"} style={fs("sm", now ? "semibold" : "normal")}>
                            {done && <Check className="w-4 h-4 inline mr-1" />}{c.label}
                          </span>
                          {canEnter && <button onClick={() => navigate(`/doctor/pre-consultation/${c.id}`)} className={`${BTN.primary} h-9`} style={fs("sm")}>Entrar na sala</button>}
                          {c.status === "ASO Pendente" && <button onClick={() => navigate(`/doctor/post-consultation/${c.id}`)} className={`${BTN.warning} h-9`} style={fs("sm")}>Emitir ASO</button>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="xl:col-span-2 space-y-5">
              <div className={`bg-card border-2 p-5 ${RC} ${waiting ? "border-success" : "border-border"}`}>
                <h3 className="mb-3 flex items-center gap-2">Sala de Espera {waiting && <span className="w-2 h-2 rounded-full bg-success animate-pulse" />}</h3>
                {waiting ? (
                  <>
                    <div className="flex items-center gap-3 mb-3">
                      <Avatar name={waiting.func} size="w-10 h-10" />
                      <div><p style={fs("sm", "medium")}>{waiting.func}</p><p className="text-text-muted" style={fs("xs")}>Esperando há {waiting.minutes} min</p></div>
                    </div>
                    {d.waiting.length > 1 && <p className="text-text-muted mb-3" style={fs("xs")}>+{d.waiting.length - 1} aguardando</p>}
                    <button onClick={() => navigate(`/doctor/video/${waiting.id}`)} className={`${BTN.primary} w-full h-11`} style={fs("base")}>Entrar</button>
                  </>
                ) : <p className="text-text-muted" style={fs("sm")}>Nenhum paciente aguardando no momento.</p>}
              </div>
              <Card className="p-5">
                <div className="flex items-center justify-between mb-3"><h3>Pendências</h3><Badge variant="warning">{d.pending.length}</Badge></div>
                {d.pending.length === 0 && <p className="text-text-muted" style={fs("sm")}>Nenhum ASO pendente</p>}
                {d.pending.map((p) => (
                  <div key={p.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                    <div><p style={fs("sm", "medium")}>{p.name}</p><p className="text-text-muted" style={fs("xs")}>{p.type} — {p.date}</p></div>
                    <button onClick={() => navigate(`/doctor/post-consultation/${p.id}`)} className="text-primary hover:underline" style={fs("sm", "normal")}>Emitir ASO</button>
                  </div>
                ))}
              </Card>
              <Card className="p-5">
                <h3 className="mb-3">Estatísticas da Semana</h3>
                <div className="grid grid-cols-2 gap-3">
                  {[{ l: "Agendadas", v: d.week.agendadas }, { l: "Realizadas", v: d.week.realizadas }, { l: "No-show", v: d.week.noshow }, { l: "ASOs emitidos", v: d.week.asos }].map((s) => (
                    <div key={s.l} className={`text-center p-3 bg-surface-hover ${RC}`}><p style={fs("h2", "bold")}>{s.v}</p><p className="text-text-muted" style={fs("xs")}>{s.l}</p></div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        </div>
      );
    }}</Loader>
  );
}

// ======================================================================= Minhas Consultas
export function Consultations() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("Todos");
  const [sel, setSel] = useState<Consultation | null>(null);
  const state = useApi<Consultation[]>("doctor", "/api/doctor/consultations");
  const all = (state.data ?? []).filter((c) => consultStatus(c.status));
  const statuses = ["Todos", ...CONSULT_STATUSES];
  const list = all.filter((c) => (status === "Todos" || consultStatus(c.status) === status) && `${c.func} ${c.empresa}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <div className="mb-6">
        <h1 style={fs("display", "bold")}>Minhas Consultas</h1>
        <p className="text-text-secondary" style={fs("sm")}>Histórico e acompanhamento de consultas</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[{ l: "Total", v: all.length }, { l: "Concluídas", v: all.filter((c) => ["ASO Emitido", "ASO Pendente"].includes(c.status)).length },
          { l: "ASO Pendente", v: all.filter((c) => c.status === "ASO Pendente").length }, { l: "Em espera", v: all.filter((c) => consultStatus(c.status) === "Em espera").length }].map((s) => (
          <Card key={s.l} className="p-4"><p className="text-text-secondary mb-1" style={fs("xs")}>{s.l}</p><p style={fs("h1", "bold")}>{s.v}</p></Card>
        ))}
      </div>
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-4">
        <div className="flex-1 w-full sm:max-w-xs"><SearchInput value={q} onChange={setQ} placeholder="Buscar paciente ou empresa..." className="w-full" /></div>
        <div className="flex items-center gap-1 flex-wrap">
          <Filter className="w-4 h-4 text-text-muted mr-1" strokeWidth={1.5} />
          {statuses.map((s) => (
            <button key={s} onClick={() => setStatus(s)} style={fs("xs", "medium")}
              className={`h-8 px-3 rounded-full transition-colors ${status === s ? "bg-primary text-primary-foreground" : "bg-card border border-border text-text-secondary hover:bg-surface-hover"}`}>{s}</button>
          ))}
        </div>
      </div>
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <Table headers={["Paciente", "Empresa", "Tipo", "Data/Hora", "Duração", "Status", "Resultado"]}>
            {list.map((c) => (
              <Tr key={c.id} onClick={() => setSel(c)}>
                <Td><div className="flex items-center gap-2.5"><Avatar name={c.func} /><div><p style={fs("sm", "medium")}>{c.func}</p><p className="text-text-muted" style={fs("xs")}>{c.cargo}</p></div></div></Td>
                <Td muted>{c.empresa}</Td><Td><Badge variant={TYPE_VARIANT[c.tipo]}>{c.tipo}</Badge></Td><Td muted>{c.data}</Td><Td muted>{c.duracao}</Td>
                <Td><ConsultStatusBadge status={c.status} /></Td><Td><ResultBadge value={c.resultado} /></Td>
              </Tr>
            ))}
          </Table>
          <div className="px-4 py-3 border-t border-border"><span className="text-text-muted" style={fs("sm")}>Mostrando {list.length} de {all.length} consultas</span></div>
        </Card>
      )}</Loader>
      {sel && (
        <Modal title="Detalhes da Consulta" subtitle={`${sel.code} — ${sel.data}`} onClose={() => setSel(null)} width={580}
          icon={<div className="w-10 h-10 rounded-full bg-primary-subtle flex items-center justify-center"><Video className="w-5 h-5 text-primary" strokeWidth={1.5} /></div>}
          footer={<>
            <button onClick={() => setSel(null)} className={BTN.ghost}>Fechar</button>
            {["Agendada", "Em espera", "Em andamento"].includes(sel.status) && <button onClick={() => navigate(`/doctor/pre-consultation/${sel.id}`)} className={BTN.outline}>Entrar na sala</button>}
            {sel.status === "ASO Pendente" && <button onClick={() => navigate(`/doctor/post-consultation/${sel.id}`)} className={BTN.warning}>Emitir ASO</button>}
            {sel.aso_id && <a href={downloadUrl(`/api/asos/${sel.aso_id}/pdf`, "doctor")} className={BTN.primary}><Download className="w-4 h-4" /> Baixar ASO</a>}
          </>}>
          <div className="space-y-5">
            <div className="flex items-center gap-2 flex-wrap">
              <ConsultStatusBadge status={sel.status} /><Badge variant={TYPE_VARIANT[sel.tipo]}>{sel.tipo}</Badge>
              {sel.resultado !== "—" && <Badge variant={RESULT_VARIANT[sel.resultado]}>{sel.resultado}</Badge>}
            </div>
            <div className={`bg-surface-hover p-4 ${RC}`}>
              <div className="flex items-center gap-2 mb-3"><User className="w-4 h-4 text-text-muted" strokeWidth={1.5} /><span style={fs("sm", "semibold")}>Paciente</span></div>
              <div className="grid grid-cols-2 gap-3">
                {[{ l: "Nome", v: sel.func }, { l: "CPF", v: sel.cpf }, { l: "Empresa", v: sel.empresa }, { l: "Departamento", v: sel.dept }, { l: "Cargo", v: sel.cargo }].map((r) => (
                  <div key={r.l}><p className="text-text-muted" style={fs("xs")}>{r.l}</p><p style={fs("sm", "medium")}>{r.v}</p></div>
                ))}
              </div>
            </div>
            <div className={`border border-border p-4 ${RC}`}>
              <div className="flex items-center gap-2 mb-3"><Calendar className="w-4 h-4 text-text-muted" strokeWidth={1.5} /><span style={fs("sm", "semibold")}>Informações</span></div>
              <InfoRows rows={[{ l: "Data/Hora", v: sel.data }, { l: "Duração", v: sel.duracao }, { l: "Tipo de Exame", v: sel.tipo }, { l: "Status", v: consultStatus(sel.status) ?? sel.status }]} />
            </div>
            {sel.obs && (
              <div className={`border border-border p-4 ${RC}`}>
                <div className="flex items-center gap-2 mb-2"><FileText className="w-4 h-4 text-text-muted" strokeWidth={1.5} /><span style={fs("sm", "semibold")}>Observações Clínicas</span></div>
                <p className="text-text-secondary" style={fs("sm")}>{sel.obs}</p>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

// ======================================================================= Pré-consulta
export type ConsultDetail = {
  consultation: Consultation;
  patient: { name: string; idade: string; sexo: string; cpf: string; cargo: string; dept: string; empresa: string; admissao: string };
  asos: { date: string; type: string; result: string }[];
  records: { date: string; doctor: string; type: string; result: string; summary: string }[];
  exams: { name: string; status: string; ok: boolean; date: string; result: string; valid: string }[];
  documents: { id: number; name: string; size: number; kind: string }[];
  coordinator: { name: string; crm: string } | null;
  patient_online: boolean;
};
export const EXAM_LABEL: Record<string, string> = { Retorno: "Retorno ao Trabalho", Mudança: "Mudança de Função" };

export function PreConsultation() {
  const { id } = useParams();
  const navigate = useNavigate();
  const state = useApi<ConsultDetail>("doctor", `/api/doctor/consultations/${id}`);
  return (
    <Loader state={state}>{(d) => {
      const c = d.consultation;
      return (
        <div>
          <Breadcrumb items={[{ label: "Consultas", to: "/doctor/dashboard" }, { label: c.func }]} />
          <div className="mb-6">
            <h1>{c.func}</h1>
            <div className="flex items-center gap-3 mt-1 flex-wrap">
              <Badge variant={TYPE_VARIANT[c.tipo]}>{EXAM_LABEL[c.tipo] ?? c.tipo}</Badge>
              <span className="text-text-secondary" style={fs("sm")}>{c.empresa} · {c.data}</span>
              {d.patient_online && <Badge variant="success" dot>Paciente na sala de espera</Badge>}
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            <Card className="p-5">
              <h3 className="mb-3">Dados do Paciente</h3>
              <InfoRows rows={[{ l: "Nome", v: d.patient.name }, { l: "Idade", v: d.patient.idade }, { l: "Sexo", v: d.patient.sexo }, { l: "CPF", v: d.patient.cpf },
                { l: "Cargo", v: d.patient.cargo }, { l: "Departamento", v: d.patient.dept }, { l: "Empresa", v: d.patient.empresa }, { l: "Admissão", v: d.patient.admissao }]} />
              <div className="mt-3">
                <p className="text-text-secondary mb-1" style={fs("xs")}>Riscos Ocupacionais</p>
                <div className="flex flex-wrap gap-1">{c.riscos.length ? c.riscos.map((r) => <Badge key={r.id} variant={r.type}>{r.name}</Badge>) : <span className="text-text-muted" style={fs("xs")}>Nenhum</span>}</div>
              </div>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3">Histórico</h3>
              <p className="text-text-secondary mb-2" style={fs("xs", "semibold")}>ASOs Anteriores</p>
              {d.asos.length === 0 && <p className="text-text-muted mb-3" style={fs("sm")}>Nenhum ASO anterior</p>}
              {d.asos.map((a, i) => (
                <div key={i} className="flex items-center justify-between py-1.5 border-b border-border">
                  <span className="text-text-secondary" style={fs("sm")}>{a.date} · {a.type}</span><Badge variant={RESULT_VARIANT[a.result]}>{a.result}</Badge>
                </div>
              ))}
              <p className="text-text-secondary mb-2 mt-3" style={fs("xs", "semibold")}>Prontuários</p>
              {d.records.slice(0, 3).map((r, i) => (
                <div key={i} className={`p-3 border border-border mb-2 ${R}`}>
                  <p style={fs("sm", "medium")}>{r.date} — {r.doctor}</p>
                  <p className="text-text-secondary mt-1" style={fs("xs")}>{r.summary}</p>
                </div>
              ))}
            </Card>
            <Card className="p-5">
              <h3 className="mb-3">Exames Complementares</h3>
              {d.exams.length === 0 && <p className="text-text-muted" style={fs("sm")}>Nenhum exame complementar</p>}
              {d.exams.map((x) => (
                <div key={x.name} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                  <div><p style={fs("sm", "medium")}>{x.name}</p><p className="text-text-muted" style={fs("xs")}>{x.status}</p></div>
                  {x.ok ? <Check className="w-4 h-4 text-success" /> : <X className="w-4 h-4 text-destructive" />}
                </div>
              ))}
              <div className={`mt-4 p-3 bg-warning/10 border border-warning/20 ${R}`}>
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0 mt-0.5" strokeWidth={1.5} />
                  <div>
                    <p className="text-warning" style={fs("sm", "medium")}>Contexto</p>
                    <p className="text-warning" style={fs("xs")}>{EXAM_LABEL[c.tipo] ?? c.tipo} — {c.cargo} · {c.dept}{c.obs ? ` — ${c.obs}` : ""}</p>
                  </div>
                </div>
              </div>
            </Card>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => navigate(`/doctor/video/${c.id}`)} className={`${BTN.primary} h-12 px-8`} style={fs("base")}>Entrar na Consulta</button>
            <button onClick={() => navigate("/doctor/dashboard")} className={`${BTN.ghost} h-12 px-6`}>Cancelar</button>
          </div>
        </div>
      );
    }}</Loader>
  );
}
