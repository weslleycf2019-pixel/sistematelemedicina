/** AD13 — Financeiro: faturas mensais por empresa e notas fiscais. Só a equipe administrativa e o contador. */
import { useRef, useState } from "react";
import { CircleDollarSign, Download, FileText, Pencil, Receipt, Trash2, Upload, Wallet } from "lucide-react";
import {
  Badge, BTN, Card, ConfirmModal, EmptyRow, Field, fs, INPUT, Loader, Modal, PageHeader, R, RC, RowMenu, StatCard, Table, Td, Tr,
} from "../../components/ui";
import { api, downloadUrl } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Invoice } from "../../lib/types";
import { SELECT } from "./Esocial";

type Data = {
  stats: { faturado_mes: string; recebido_ano: string; a_receber: string; vencidas: number; previa_mes: string };
  price: string; this_month: string; this_month_label: string;
  competencias: { value: string; label: string }[];
  preview: { empresa: string; exames: number; valor: string }[];
  items: Invoice[];
};

function previousMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Planilha para o contador (abre no Excel). */
function exportCsv(rows: Invoice[]) {
  const head = ["Competência", "Empresa", "Razão social", "CNPJ", "Exames", "Valor", "Vencimento", "Status", "Pago em", "NF", "NF emitida em"];
  const body = rows.map((i) => [i.competencia_label, i.empresa, i.razao, i.cnpj, i.exames, (i.valor_centavos / 100).toFixed(2).replace(".", ","),
    i.vencimento, i.status, i.paga_em, i.numero_nf, i.nf_emitida_em]);
  const csv = "\ufeff" + [head, ...body].map((r) => r.join(";")).join("\n");
  Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: "faturas.csv" }).click();
}

export function Financeiro() {
  const toast = useToast();
  const [comp, setComp] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genComp, setGenComp] = useState("");
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [deleting, setDeleting] = useState<Invoice | null>(null);
  const [nfFor, setNfFor] = useState<Invoice | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const state = useApi<Data>("admin", `/api/admin/invoices?competencia=${comp}`);

  const generate = async () => {
    try {
      const r = await api("admin").post<{ created: number; skipped: number }>("/api/admin/invoices/generate", { competencia: genComp });
      toast(r.created ? `${r.created} fatura(s) gerada(s)` : r.skipped ? "As faturas dessa competência já existiam" : "Nenhum exame concluído nessa competência");
      setGenerating(false);
      setComp(genComp);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const remove = async () => {
    if (!deleting) return;
    try {
      await api("admin").del(`/api/admin/invoices/${deleting.id}`);
      toast("Fatura excluída");
      setDeleting(null);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const uploadNf = async (file: File) => {
    if (!nfFor) return;
    const form = new FormData();
    form.append("file", file);
    try {
      await api("admin").upload(`/api/admin/invoices/${nfFor.id}/nf`, form);
      toast("Nota fiscal anexada");
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); } finally { setNfFor(null); }
  };
  const pickNf = (i: Invoice) => { setNfFor(i); setTimeout(() => fileRef.current?.click()); };

  return (
    <div>
      <input ref={fileRef} type="file" accept=".pdf,.xml" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadNf(f); else setNfFor(null); }} />
      <Loader state={state}>{(d) => (
        <>
          <PageHeader title="Financeiro" subtitle={`Faturamento por empresa · ${d.price} por exame concluído (Configurações)`}>
            <select value={comp} onChange={(e) => setComp(e.target.value)} className={SELECT}>
              <option value="">Todas as competências</option>
              {d.competencias.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <button onClick={() => exportCsv(d.items)} disabled={!d.items.length} className={BTN.secondary}><Download className="w-4 h-4" strokeWidth={1.5} /> CSV para o contador</button>
            <button onClick={() => { setGenComp(previousMonth()); setGenerating(true); }} className={BTN.primary}>
              <Receipt className="w-4 h-4" strokeWidth={1.5} /> Gerar faturas
            </button>
          </PageHeader>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard label="Faturado no mês anterior" value={d.stats.faturado_mes} icon={Receipt} />
            <StatCard label="A receber" value={d.stats.a_receber} icon={Wallet}
              sub={d.stats.vencidas ? `${d.stats.vencidas} fatura(s) vencida(s)` : "Nenhuma vencida"} subClass={d.stats.vencidas ? "text-destructive" : "text-text-secondary"} />
            <StatCard label={`Recebido em ${new Date().getFullYear()}`} value={d.stats.recebido_ano} icon={CircleDollarSign} />
            <StatCard label={`Prévia de ${d.this_month_label}`} value={d.stats.previa_mes} sub="Exames concluídos até hoje" />
          </div>
          <Card className="overflow-hidden mb-6">
            <Table headers={["Competência", "Empresa", "Exames", "Valor", "Vencimento", "Status", "Nota fiscal", ""]}>
              {d.items.length === 0 && <EmptyRow cols={8} text="Nenhuma fatura. Use “Gerar faturas” ao fechar o mês." />}
              {d.items.map((i) => (
                <Tr key={i.id} onClick={() => setEditing(i)}>
                  <Td>{i.competencia_label}</Td>
                  <Td strong>{i.empresa}<div className="text-text-muted" style={fs("xs")}>{i.cnpj}</div></Td>
                  <Td muted>{i.exames}</Td>
                  <Td strong>{i.valor}</Td>
                  <Td muted>{i.vencimento}{i.status === "Paga" && <div style={fs("xs")}>Paga em {i.paga_em}</div>}</Td>
                  <Td><Badge variant={i.status_variant} dot>{i.status}</Badge></Td>
                  <Td>{i.numero_nf ? <>
                    {i.nf_file
                      ? <a href={downloadUrl(`/api/invoices/${i.id}/nf`, "admin")} onClick={(e) => e.stopPropagation()} className="text-primary hover:underline inline-flex items-center gap-1" style={fs("sm")}><FileText className="w-3.5 h-3.5" /> NF {i.numero_nf}</a>
                      : <span style={fs("sm")}>NF {i.numero_nf}</span>}
                    <div className="text-text-muted" style={fs("xs")}>{i.nf_emitida_em}</div>
                  </> : <span className="text-text-muted" style={fs("sm")}>Não emitida</span>}</Td>
                  <Td><RowMenu items={[
                    { icon: Pencil, label: "Editar / registrar pagamento", action: () => setEditing(i) },
                    { icon: Upload, label: i.nf_file ? "Trocar arquivo da NF" : "Anexar arquivo da NF", action: () => pickNf(i) },
                    ...(i.status_raw !== "Paga" ? [{ icon: Trash2, label: "Excluir fatura", action: () => setDeleting(i), danger: true }] : []),
                  ]} /></Td>
                </Tr>
              ))}
            </Table>
          </Card>
          {d.preview.length > 0 && (
            <Card className="p-5">
              <h3 className="mb-1">Prévia de {d.this_month_label}</h3>
              <p className="text-text-muted mb-3" style={fs("xs")}>Exames concluídos até agora. A fatura é gerada no fechamento do mês.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {d.preview.map((p) => (
                  <div key={p.empresa} className={`bg-surface-hover p-3 ${RC}`}>
                    <p style={fs("sm", "medium")}>{p.empresa}</p>
                    <p className="text-text-secondary" style={fs("xs")}>{p.exames} exame(s) · {p.valor}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
          {generating && (
            <Modal title="Gerar faturas" onClose={() => setGenerating(false)} width={440}
              footer={<><button onClick={() => setGenerating(false)} className={BTN.ghost}>Cancelar</button><button onClick={generate} disabled={!genComp} className={BTN.primary}>Gerar</button></>}>
              <Field label="Competência"><input type="month" value={genComp} max={d.this_month} onChange={(e) => setGenComp(e.target.value)} className={INPUT} /></Field>
              <p className="text-text-muted mt-3" style={fs("xs")}>
                Cria uma fatura por empresa com os exames concluídos no mês × {d.price}, vencendo no dia 10 do mês seguinte.
                Empresas que já têm fatura nessa competência são puladas.
              </p>
            </Modal>
          )}
        </>
      )}</Loader>
      {editing && <InvoiceModal invoice={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); state.reload(); }} />}
      {deleting && (
        <ConfirmModal title="Excluir fatura" icon={<Trash2 className="w-6 h-6" strokeWidth={1.5} />} confirmLabel="Excluir"
          message={<>Excluir a fatura de <strong className="text-foreground">{deleting.empresa}</strong> ({deleting.competencia_label}, {deleting.valor})?</>}
          warning="Para refazê-la, use “Gerar faturas” de novo com a mesma competência."
          onConfirm={remove} onClose={() => setDeleting(null)} />
      )}
    </div>
  );
}

function InvoiceModal({ invoice: i, onClose, onDone }: { invoice: Invoice; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    status: i.status_raw, paga_em: i.paga_em_iso || new Date().toISOString().slice(0, 10), vencimento: i.vencimento_iso,
    numero_nf: i.numero_nf, nf_emitida_em: i.nf_emitida_em_iso, valor: (i.valor_centavos / 100).toFixed(2).replace(".", ","),
  });
  const [busy, setBusy] = useState(false);
  const cents = Math.round(Number(f.valor.replace(/\./g, "").replace(",", ".")) * 100);
  const save = async () => {
    setBusy(true);
    try {
      await api("admin").put(`/api/admin/invoices/${i.id}`, {
        status: f.status, paga_em: f.status === "Paga" ? f.paga_em : null, vencimento: f.vencimento,
        numero_nf: f.numero_nf, nf_emitida_em: f.nf_emitida_em || null, valor_centavos: cents,
      });
      toast("Fatura atualizada");
      onDone();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Fatura · ${i.empresa}`} subtitle={`${i.competencia_label} · ${i.exames} exame(s)`} onClose={onClose} width={520}
      footer={<><button onClick={onClose} className={BTN.ghost}>Cancelar</button><button onClick={save} disabled={busy || !Number.isFinite(cents) || cents < 0} className={BTN.primary}>Salvar</button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Valor (R$)"><input value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} className={INPUT} inputMode="decimal" /></Field>
          <Field label="Vencimento"><input type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} className={INPUT} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Status">
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={INPUT}>
              <option>Pendente</option><option>Paga</option><option>Cancelada</option>
            </select>
          </Field>
          {f.status === "Paga" && <Field label="Pago em"><input type="date" value={f.paga_em} onChange={(e) => setF({ ...f, paga_em: e.target.value })} className={INPUT} /></Field>}
        </div>
        <div className={`border border-border p-4 ${R}`}>
          <p className="mb-3" style={fs("sm", "semibold")}>Nota fiscal</p>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Número"><input value={f.numero_nf} onChange={(e) => setF({ ...f, numero_nf: e.target.value })} className={INPUT} maxLength={30} /></Field>
            <Field label="Emitida em"><input type="date" value={f.nf_emitida_em} onChange={(e) => setF({ ...f, nf_emitida_em: e.target.value })} className={INPUT} /></Field>
          </div>
          <p className="text-text-muted mt-2" style={fs("xs")}>O arquivo (PDF ou XML) é anexado pelo menu ⋯ da fatura.</p>
        </div>
      </div>
    </Modal>
  );
}
