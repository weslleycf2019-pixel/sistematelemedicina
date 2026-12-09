/** AD12 — eSocial: S-2220 (ASOs) e S-2210 (CATs) de todas as empresas, com XML e controle de transmissão. */
import { useState } from "react";
import { CircleCheckBig, Eye, FileCode, RotateCcw, Send } from "lucide-react";
import { CatDetailModal, CatStatusBadge } from "../../components/CatDetail";
import {
  Badge, BTN, Card, Field, fs, INPUT, Loader, Modal, PageHeader, R, RowMenu, SearchInput, StatCard, Table, Td, Tr, TYPE_VARIANT,
  EmptyRow,
} from "../../components/ui";
import { api, downloadFile } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Cat, Company } from "../../lib/types";

type AsoRow = {
  id: number; evento: string; ref: string; func: string; cpf: string; empresa: string; company_id: number; tipo: string; data: string;
  sent: boolean; receipt: string; sent_at: string; problems: string[]; signed: boolean;
};
type Overview = {
  stats: { s2220_pendentes: number; s2220_bloqueados: number; s2210_pendentes: number; s2210_atrasadas: number; transmitidos_mes: number };
  s2220: AsoRow[]; s2210: Cat[];
};
type Marking = { kind: "aso" | "cat"; id: number; label: string };
const TABS = ["S-2220 · Monitoramento da saúde", "S-2210 · CAT"];
export const SELECT = `h-10 px-3 bg-input-background border border-input focus:border-primary focus:outline-none ${R}`;

export function Esocial() {
  const toast = useToast();
  const [tab, setTab] = useState(new URLSearchParams(location.search).get("evento") === "S-2210" ? 1 : 0);
  const [company, setCompany] = useState("");
  const [q, setQ] = useState("");
  const [onlyPending, setOnlyPending] = useState(true);
  const [marking, setMarking] = useState<Marking | null>(null);
  const [receipt, setReceipt] = useState("");
  const [busy, setBusy] = useState(false);
  const [catId, setCatId] = useState<number | null>(null);
  const companies = useApi<Company[]>("admin", "/api/admin/companies");
  const state = useApi<Overview>("admin", `/api/admin/esocial?company_id=${company}`);
  const cat = useApi<Cat>("admin", catId ? `/api/admin/cats/${catId}` : null);
  const match = (s: string) => s.toLowerCase().includes(q.toLowerCase());

  const mark = async (kind: "aso" | "cat", id: number, sent: boolean, rec = "") => {
    setBusy(true);
    try {
      await api("admin").post(`/api/admin/${kind === "aso" ? "asos" : "cats"}/${id}/esocial-sent`, { sent, receipt: rec });
      toast(sent ? "Evento marcado como transmitido" : "Evento voltou para pendente");
      setMarking(null);
      state.reload();
      if (catId) cat.reload();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const xml = (a: AsoRow) =>
    downloadFile(`/api/admin/asos/${a.id}/esocial`, "admin", `S-2220_ASO${String(a.id).padStart(6, "0")}.xml`)
      .catch(() => toast(a.problems.length ? `Não dá para gerar: ${a.problems.join(", ")}` : "Não foi possível gerar o XML", "error"));
  const zip = () =>
    downloadFile(`/api/admin/esocial/pending.zip?company_id=${company}`, "admin", "S-2220_pendentes.zip").catch(() => toast("Nenhum ASO pendente", "error"));
  const startMark = (m: Marking) => { setReceipt(""); setMarking(m); };

  return (
    <div>
      <PageHeader title="eSocial" subtitle="Eventos de SST gerados pela plataforma e transmitidos pela ConsultService">
        <select value={company} onChange={(e) => setCompany(e.target.value)} className={SELECT}>
          <option value="">Todas as empresas</option>
          {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.fantasia}</option>)}
        </select>
        <button onClick={zip} className={BTN.primary}><FileCode className="w-4 h-4" strokeWidth={1.5} /> XMLs pendentes (S-2220)</button>
      </PageHeader>
      <Loader state={state}>{(d) => {
        const asos = d.s2220.filter((a) => (!onlyPending || !a.sent) && (match(a.func) || a.cpf.includes(q) || match(a.empresa)));
        const cats = d.s2210.filter((c) => (!onlyPending || !c.esocial_sent) && (match(c.func) || c.cpf.includes(q) || match(c.empresa)));
        return (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
              <StatCard label="S-2220 pendentes" value={d.stats.s2220_pendentes} icon={Send}
                sub={d.stats.s2220_bloqueados ? `${d.stats.s2220_bloqueados} com dados faltando` : "Todos prontos para gerar"}
                subClass={d.stats.s2220_bloqueados ? "text-warning" : "text-text-secondary"} />
              <StatCard label="S-2210 pendentes" value={d.stats.s2210_pendentes} icon={Send}
                sub={d.stats.s2210_atrasadas ? `${d.stats.s2210_atrasadas} fora do prazo legal` : "Nenhuma fora do prazo"}
                subClass={d.stats.s2210_atrasadas ? "text-destructive" : "text-text-secondary"} />
              <StatCard label="Transmitidos este mês" value={d.stats.transmitidos_mes} icon={CircleCheckBig} />
            </div>
            <div className="flex flex-col md:flex-row md:items-end justify-between border-b border-border mb-4 gap-3">
              <div className="flex overflow-x-auto">
                {TABS.map((t, i) => (
                  <button key={t} onClick={() => setTab(i)} style={fs("sm", "medium")}
                    className={`h-12 px-5 border-b-2 whitespace-nowrap transition-colors ${tab === i ? "text-primary border-primary" : "text-text-secondary border-transparent hover:text-foreground"}`}>{t}</button>
                ))}
              </div>
              <div className="flex items-center gap-3 pb-2">
                <label className="flex items-center gap-2 text-text-secondary" style={fs("sm")}>
                  <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} className="w-4 h-4 accent-primary" /> Só pendentes
                </label>
                <SearchInput value={q} onChange={setQ} placeholder="Funcionário, CPF ou empresa..." />
              </div>
            </div>
            {tab === 0 ? (
              <Card className="overflow-hidden">
                <Table headers={["ASO", "Funcionário", "Empresa", "Tipo", "Emissão", "Situação", "Recibo", ""]}>
                  {asos.length === 0 && <EmptyRow cols={8} text={onlyPending ? "Nenhum S-2220 pendente" : "Nenhum ASO emitido"} />}
                  {asos.map((a) => (
                    <Tr key={a.id}>
                      <Td muted>{a.ref}</Td>
                      <Td strong>{a.func}<div className="text-text-muted" style={fs("xs")}>{a.cpf}</div></Td>
                      <Td muted>{a.empresa}</Td>
                      <Td><Badge variant={TYPE_VARIANT[a.tipo]}>{a.tipo}</Badge></Td>
                      <Td muted>{a.data}</Td>
                      <Td>{a.sent ? <Badge variant="success" dot>Transmitido</Badge>
                        : a.problems.length ? <span title={a.problems.join(", ")}><Badge variant="danger" dot>{a.problems[0]}</Badge></span>
                        : <Badge variant="warning" dot>Pendente</Badge>}</Td>
                      <Td muted>{a.sent ? <>{a.receipt || "—"}<div style={fs("xs")}>{a.sent_at}</div></> : "—"}</Td>
                      <Td><RowMenu items={[
                        { icon: FileCode, label: "Baixar XML S-2220", action: () => xml(a) },
                        a.sent
                          ? { icon: RotateCcw, label: "Voltar para pendente", action: () => mark("aso", a.id, false) }
                          : { icon: Send, label: "Marcar transmitido", action: () => startMark({ kind: "aso", id: a.id, label: `S-2220 · ${a.ref} · ${a.func}` }) },
                      ]} /></Td>
                    </Tr>
                  ))}
                </Table>
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <Table headers={["CAT", "Acidentado", "Empresa", "Tipo", "Acidente", "Prazo", "Situação", ""]}>
                  {cats.length === 0 && <EmptyRow cols={8} text={onlyPending ? "Nenhuma CAT pendente" : "Nenhuma CAT registrada"} />}
                  {cats.map((c) => (
                    <Tr key={c.id} onClick={() => setCatId(c.id)}>
                      <Td muted>{c.code}</Td>
                      <Td strong>{c.func}<div className="text-text-muted" style={fs("xs")}>{c.cpf}</div></Td>
                      <Td muted>{c.empresa}</Td>
                      <Td>{c.tipo_acidente}</Td>
                      <Td muted>{c.data}</Td>
                      <Td muted>{c.prazo}</Td>
                      <Td><CatStatusBadge cat={c} /></Td>
                      <Td><RowMenu items={[
                        { icon: Eye, label: "Ver CAT", action: () => setCatId(c.id) },
                        c.esocial_sent
                          ? { icon: RotateCcw, label: "Voltar para pendente", action: () => mark("cat", c.id, false) }
                          : { icon: Send, label: "Marcar transmitida", action: () => startMark({ kind: "cat", id: c.id, label: `S-2210 · ${c.code} · ${c.func}` }) },
                      ]} /></Td>
                    </Tr>
                  ))}
                </Table>
              </Card>
            )}
            <p className="text-text-muted mt-3" style={fs("xs")}>
              O S-2220 sai pronto em XML; o S-2210 é digitado no software de eSocial a partir da CAT. Depois de transmitir, registre o número do recibo aqui —
              a empresa acompanha a situação na ficha de cada funcionário.
            </p>
          </>
        );
      }}</Loader>
      {marking && (
        <Modal title="Marcar como transmitido" subtitle={marking.label} onClose={() => setMarking(null)} width={440}
          footer={<><button onClick={() => setMarking(null)} className={BTN.ghost}>Cancelar</button>
            <button onClick={() => mark(marking.kind, marking.id, true, receipt)} disabled={busy} className={BTN.primary}>Confirmar</button></>}>
          <Field label="Número do recibo (opcional)">
            <input value={receipt} onChange={(e) => setReceipt(e.target.value)} className={INPUT} placeholder="1.2.0000000000000000000" autoFocus />
          </Field>
          <p className="text-text-muted mt-2" style={fs("xs")}>É o recibo devolvido pelo eSocial após o processamento do evento.</p>
        </Modal>
      )}
      {catId && <CatDetailModal state={cat} onClose={() => setCatId(null)}
        footer={(c) => <>
          <button onClick={() => setCatId(null)} className={BTN.ghost}>Fechar</button>
          {!c.esocial_sent && <button onClick={() => { setCatId(null); startMark({ kind: "cat", id: c.id, label: `S-2210 · ${c.code} · ${c.func}` }); }} className={BTN.primary}><Send className="w-4 h-4" /> Marcar transmitida</button>}
        </>} />}
    </div>
  );
}
