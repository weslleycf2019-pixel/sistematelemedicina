/** Portal da Empresa: Consultas, ASOs emitidos e Relatórios. */
import { useState } from "react";
import { Calendar, CalendarClock, CalendarX2, CircleCheckBig, Copy, Download, FileCheck, FileCode, FileText, User, Video } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CancelModal, RescheduleModal } from "../../components/ConsultationActions";
import {
  Badge, BTN, Card, fs, InfoRows, Loader, Modal, PageHeader, R, RC, RESULT_VARIANT, ResultBadge, SearchInput, STATUS_VARIANT,
  Table, Td, Tr, TYPE_VARIANT,
} from "../../components/ui";
import { api, downloadFile, downloadUrl } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Consultation } from "../../lib/types";

export function Consultations() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Consultation | null>(null);
  const [action, setAction] = useState<{ kind: "reschedule" | "cancel"; c: Consultation } | null>(null);
  const state = useApi<Consultation[]>("company", "/api/company/consultations");
  const startAction = (kind: "reschedule" | "cancel") => { if (sel) { setAction({ kind, c: sel }); setSel(null); } };
  const list = (state.data ?? []).filter((c) => `${c.func} ${c.medico}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader title="Consultas"><SearchInput value={q} onChange={setQ} /></PageHeader>
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <Table headers={["Funcionário", "Tipo", "Médico", "Data/Hora", "Status", "Resultado", "ASO"]}>
            {list.map((c) => (
              <Tr key={c.id} onClick={() => setSel(c)}>
                <Td strong>{c.func}</Td><Td><Badge variant={TYPE_VARIANT[c.tipo]}>{c.tipo}</Badge></Td><Td>{c.medico}</Td><Td muted>{c.data}</Td>
                <Td><Badge variant={STATUS_VARIANT[c.status]} dot>{c.status}</Badge></Td>
                <Td><ResultBadge value={c.resultado} /></Td>
                <Td>{c.aso_id ? (
                  <a href={downloadUrl(`/api/asos/${c.aso_id}/pdf`, "company")} onClick={(e) => e.stopPropagation()} className="p-1.5 text-primary hover:bg-primary-subtle/30 rounded inline-flex"><Download className="w-4 h-4" strokeWidth={1.5} /></a>
                ) : <span className="text-text-muted">—</span>}</Td>
              </Tr>
            ))}
          </Table>
        </Card>
      )}</Loader>
      {sel && (
        <Modal title="Detalhes da Consulta" subtitle={sel.code} onClose={() => setSel(null)} width={600}
          icon={<div className="w-10 h-10 rounded-full bg-primary-subtle flex items-center justify-center"><Video className="w-5 h-5 text-primary" strokeWidth={1.5} /></div>}
          footer={<>
            {sel.status === "Agendada" && <>
              <button onClick={() => startAction("cancel")} className={`${BTN.ghost} !text-destructive mr-auto`}><CalendarX2 className="w-4 h-4" strokeWidth={1.5} /> Cancelar consulta</button>
              <button onClick={() => startAction("reschedule")} className={BTN.outline}><CalendarClock className="w-4 h-4" strokeWidth={1.5} /> Remarcar</button>
            </>}
            <button onClick={() => setSel(null)} className={BTN.ghost}>Fechar</button>
            {sel.aso_id && <a href={downloadUrl(`/api/asos/${sel.aso_id}/pdf`, "company")} className={BTN.primary}><Download className="w-4 h-4" /> Baixar ASO</a>}</>}>
          <div className="space-y-5">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={STATUS_VARIANT[sel.status]} dot>{sel.status}</Badge><Badge variant={TYPE_VARIANT[sel.tipo]}>{sel.tipo}</Badge>
              {sel.resultado !== "—" && <Badge variant={RESULT_VARIANT[sel.resultado]}>{sel.resultado}</Badge>}
            </div>
            <div className={`bg-surface-hover p-4 ${RC}`}>
              <div className="flex items-center gap-3 mb-3"><User className="w-4 h-4 text-text-muted" strokeWidth={1.5} /><span style={fs("sm", "semibold")}>Funcionário</span></div>
              <div className="grid grid-cols-2 gap-3">
                {[{ l: "Nome", v: sel.func }, { l: "CPF", v: sel.cpf }, { l: "Departamento", v: sel.dept }, { l: "Cargo", v: sel.cargo }].map((r) => (
                  <div key={r.l}><p className="text-text-muted" style={fs("xs")}>{r.l}</p><p style={fs("sm", "medium")}>{r.v}</p></div>
                ))}
              </div>
            </div>
            <div className={`border border-border p-4 ${RC}`}>
              <div className="flex items-center gap-3 mb-3"><Calendar className="w-4 h-4 text-text-muted" strokeWidth={1.5} /><span style={fs("sm", "semibold")}>Informações da Consulta</span></div>
              <InfoRows rows={[{ l: "Médico", v: sel.medico }, { l: "Data/Hora", v: sel.data }, { l: "Duração", v: sel.duracao }, { l: "Tipo de Exame", v: sel.tipo }]} />
            </div>
            {sel.status === "Agendada" && sel.token && (
              <div className={`p-3 bg-info/10 border border-info/20 flex items-center gap-2 ${R}`}>
                <span className="flex-1 truncate text-info" style={fs("xs")}>Link do funcionário: {location.origin}/consultation/{sel.token}</span>
                <button onClick={() => { navigator.clipboard.writeText(`${location.origin}/consultation/${sel.token}`); toast("Link copiado"); }} className="text-info"><Copy className="w-4 h-4" /></button>
              </div>
            )}
            {sel.obs && (
              <div className={`border border-border p-4 ${RC}`}>
                <div className="flex items-center gap-3 mb-2"><FileText className="w-4 h-4 text-text-muted" strokeWidth={1.5} /><span style={fs("sm", "semibold")}>Observações</span></div>
                <p className="text-text-secondary" style={fs("sm")}>{sel.obs}</p>
              </div>
            )}
          </div>
        </Modal>
      )}
      {action?.kind === "reschedule" && <RescheduleModal consultation={action.c} onClose={() => setAction(null)} onDone={state.reload} />}
      {action?.kind === "cancel" && <CancelModal consultation={action.c} onClose={() => setAction(null)} onDone={state.reload} />}
    </div>
  );
}

type Aso = {
  id: number; func: string; cpf: string; tipo: string; resultado: string; medico: string; data: string;
  assinado: boolean; esocial_sent: boolean; matricula: boolean;
};

export function Asos() {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Aso | null>(null);
  const [downloading, setDownloading] = useState(false);
  const toast = useToast();
  const state = useApi<Aso[]>("company", "/api/company/asos");
  const pending = (state.data ?? []).filter((a) => !a.esocial_sent).length;

  const xml = (a: Aso) =>
    downloadFile(`/api/company/asos/${a.id}/esocial`, "company", `S-2220_ASO${String(a.id).padStart(6, "0")}.xml`)
      .catch(() => toast(a.matricula ? "Não foi possível gerar o XML" : `Cadastre a matrícula eSocial de ${a.func} (Funcionários → Editar)`, "error"));
  const zip = () =>
    downloadFile("/api/company/esocial/pending.zip", "company", "S-2220_pendentes.zip").catch(() => toast("Nenhum ASO pendente", "error"));
  const markSent = async (a: Aso) => {
    try {
      await api("company").post(`/api/company/asos/${a.id}/esocial-sent`, { sent: !a.esocial_sent });
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const list = (state.data ?? []).filter((a) => a.func.toLowerCase().includes(q.toLowerCase()) || a.cpf.includes(q));

  const download = () => {
    if (!sel) return;
    setDownloading(true);
    window.location.href = downloadUrl(`/api/asos/${sel.id}/pdf`, "company");
    setTimeout(() => { setSel(null); setDownloading(false); }, 1500);
  };

  return (
    <div>
      <PageHeader title="ASOs Emitidos" subtitle={`${state.data?.length ?? 0} documentos · ${pending} pendente(s) no eSocial`}>
        <SearchInput value={q} onChange={setQ} />
        <button onClick={zip} disabled={!pending} className={BTN.secondary} title="Baixa o XML S-2220 de todos os ASOs ainda não transmitidos">
          <FileCode className="w-4 h-4" strokeWidth={1.5} /> XMLs pendentes (S-2220)
        </button>
      </PageHeader>
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <Table headers={["Funcionário", "CPF", "Tipo", "Resultado", "Médico", "Data", "Assinatura", "eSocial", "Download"]}>
            {list.map((a) => (
              <Tr key={a.id} className={a.resultado === "Inapto" ? "border-l-2 border-l-destructive" : a.resultado === "Apto c/ Restrições" ? "border-l-2 border-l-warning" : ""}>
                <Td strong>{a.func}</Td><Td muted>{a.cpf}</Td><Td><Badge variant={TYPE_VARIANT[a.tipo]}>{a.tipo}</Badge></Td>
                <Td><Badge variant={RESULT_VARIANT[a.resultado]}>{a.resultado}</Badge></Td><Td>{a.medico}</Td><Td muted>{a.data}</Td>
                <Td>{a.assinado ? <Badge variant="success">ICP-Brasil</Badge> : <Badge variant="gray">Sem assinatura</Badge>}</Td>
                <Td>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => markSent(a)} title={a.esocial_sent ? "Marcar como pendente" : "Marcar como transmitido"}>
                      <Badge variant={a.esocial_sent ? "success" : "warning"}>{a.esocial_sent ? "Transmitido" : "Pendente"}</Badge>
                    </button>
                    <button onClick={() => xml(a)} className="text-primary hover:underline" style={fs("xs")} title="Baixar XML S-2220">XML</button>
                  </div>
                </Td>
                <Td><button onClick={() => setSel(a)} className={`h-8 px-3 bg-primary text-primary-foreground hover:bg-primary-light flex items-center gap-1.5 ${R}`} style={fs("xs")}><Download className="w-3.5 h-3.5" /> Baixar</button></Td>
              </Tr>
            ))}
          </Table>
        </Card>
      )}</Loader>
      {sel && (downloading ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <Card className="w-full max-w-[440px] p-8 text-center">
            <div className="w-14 h-14 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-3"><CircleCheckBig className="w-7 h-7 text-success" /></div>
            <h3 className="mb-1">Download iniciado!</h3>
            <p className="text-text-secondary" style={fs("sm")}>ASO de {sel.func} sendo baixado...</p>
          </Card>
        </div>
      ) : (
        <Modal title="Baixar ASO" onClose={() => setSel(null)} width={440}
          icon={<div className="w-10 h-10 rounded-full bg-primary-subtle flex items-center justify-center"><FileCheck className="w-5 h-5 text-primary" strokeWidth={1.5} /></div>}
          footer={<><button onClick={() => setSel(null)} className={BTN.ghost}>Cancelar</button><button onClick={download} className={BTN.primary}><Download className="w-4 h-4" /> Confirmar Download</button></>}>
          <p className="text-text-secondary mb-4" style={fs("sm")}>Confirma o download do ASO para o funcionário abaixo?</p>
          <div className={`bg-surface-hover p-4 ${RC}`}>
            <InfoRows rows={[{ l: "Funcionário", v: sel.func }, { l: "CPF", v: sel.cpf }, { l: "Tipo de Exame", v: sel.tipo }, { l: "Resultado", v: sel.resultado }, { l: "Médico", v: sel.medico }, { l: "Data", v: sel.data }]} />
          </div>
          <p className="text-text-muted mt-3" style={fs("xs")}>O documento será baixado em formato PDF.</p>
        </Modal>
      ))}
    </div>
  );
}

type ReportData = {
  stats: { realizados_mes: number; pendentes: number; vencidos: number; em_dia_pct: number };
  per_month: { name: string; value: number }[];
  pendentes: { name: string; cargo: string; ultimo: string; venc: string; status: string }[];
};

/** Exporta a lista de periódicos pendentes em CSV (abre no Excel). */
function exportPending(rows: ReportData["pendentes"]) {
  const csv = "﻿" + [["Nome", "Cargo", "Último Exame", "Vencimento", "Status"], ...rows.map((r) => [r.name, r.cargo, r.ultimo, r.venc, r.status])].map((r) => r.join(";")).join("\n");
  Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: "periodicos_pendentes.csv" }).click();
}

export function Reports() {
  const toast = useToast();
  const state = useApi<ReportData>("company", "/api/company/reports");
  return (
    <Loader state={state}>{(d) => (
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
          <h1 style={fs("display", "bold")}>Relatórios</h1>
          <div className="flex gap-2">
            <button onClick={() => exportPending(d.pendentes)} className={BTN.secondary}><Download className="w-4 h-4" strokeWidth={1.5} /> Exportar CSV</button>
            <button onClick={() => downloadFile("/api/company/employees/export", "company", "funcionarios.xlsx").catch((e) => toast(e.message, "error"))} className={BTN.secondary}>
              <Download className="w-4 h-4" strokeWidth={1.5} /> Exportar XLSX
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5 mb-6 md:mb-8">
          {[{ l: "Exames realizados (mês)", v: d.stats.realizados_mes }, { l: "Pendentes", v: d.stats.pendentes },
            { l: "Vencidos", v: d.stats.vencidos, danger: true }, { l: "% Em Dia", v: `${d.stats.em_dia_pct}%` }].map((s) => (
            <Card key={s.l} className="p-5"><p className="text-text-secondary" style={fs("sm")}>{s.l}</p><p className={s.danger ? "text-destructive" : ""} style={fs("display", "bold")}>{s.v}</p></Card>
          ))}
        </div>
        <Card className="p-5 mb-8">
          <h3 className="mb-4">Exames por Mês</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={d.per_month}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: "var(--text-muted)" }} /><YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "var(--text-muted)" }} /><Tooltip />
              <Bar dataKey="value" name="Exames" fill="var(--primary)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-border"><h3>Funcionários com Periódico Pendente</h3></div>
          <Table headers={["Nome", "Cargo", "Último Exame", "Vencimento", "Status"]}>
            {d.pendentes.map((p) => (
              <Tr key={p.name}><Td strong>{p.name}</Td><Td muted>{p.cargo}</Td><Td muted>{p.ultimo}</Td><Td>{p.venc}</Td>
                <Td><Badge variant={p.status === "Vencido" ? "danger" : p.status === "Urgente" ? "warning" : "success"}>{p.status}</Badge></Td></Tr>
            ))}
          </Table>
        </Card>
      </div>
    )}</Loader>
  );
}
