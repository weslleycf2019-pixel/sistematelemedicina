/** AD14 — Documentos SST (PGR, PCMSO, LTCAT...) de cada empresa, com validade. */
import { useRef, useState } from "react";
import { Download, FolderOpen, Pencil, Trash2, Upload } from "lucide-react";
import {
  Badge, BTN, Card, ConfirmModal, EmptyRow, Field, fs, INPUT, Loader, Modal, PageHeader, RowMenu, SearchInput, StatCard, Table, Td, Tr,
} from "../../components/ui";
import { api, downloadUrl } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Company, SstDoc } from "../../lib/types";
import { SELECT } from "./Esocial";

type Data = { tipos: string[]; items: SstDoc[] };

export function SstDocuments() {
  const toast = useToast();
  const [company, setCompany] = useState("");
  const [q, setQ] = useState("");
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<SstDoc | null>(null);
  const [deleting, setDeleting] = useState<SstDoc | null>(null);
  const companies = useApi<Company[]>("admin", "/api/admin/companies");
  const state = useApi<Data>("admin", `/api/admin/sst-documents?company_id=${company}`);

  const remove = async () => {
    if (!deleting) return;
    try {
      await api("admin").del(`/api/admin/sst-documents/${deleting.id}`);
      toast("Documento excluído");
      setDeleting(null);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <div>
      <PageHeader title="Documentos SST" subtitle="PGR, PCMSO, LTCAT e laudos de cada empresa. O RH vê e baixa na Ficha da Empresa.">
        <select value={company} onChange={(e) => setCompany(e.target.value)} className={SELECT}>
          <option value="">Todas as empresas</option>
          {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.fantasia}</option>)}
        </select>
        <button onClick={() => setUploading(true)} className={BTN.primary}><Upload className="w-4 h-4" strokeWidth={1.5} /> Enviar documento</button>
      </PageHeader>
      <Loader state={state}>{(d) => {
        const list = d.items.filter((x) => `${x.name} ${x.tipo} ${x.empresa}`.toLowerCase().includes(q.toLowerCase()));
        const vencidos = d.items.filter((x) => x.status === "Vencido").length;
        const vencendo = d.items.filter((x) => x.status.startsWith("Vence em")).length;
        return (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
              <StatCard label="Documentos" value={d.items.length} icon={FolderOpen} />
              <StatCard label="Vencendo em 60 dias" value={vencendo} valueClass={vencendo ? "text-warning" : "text-foreground"} />
              <StatCard label="Vencidos" value={vencidos} valueClass={vencidos ? "text-destructive" : "text-foreground"} />
            </div>
            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex justify-end"><SearchInput value={q} onChange={setQ} placeholder="Documento, tipo ou empresa..." /></div>
              <Table headers={["Documento", "Tipo", "Empresa", "Validade", "Situação", "Enviado", ""]}>
                {list.length === 0 && <EmptyRow cols={7} text="Nenhum documento enviado" />}
                {list.map((x) => (
                  <Tr key={x.id}>
                    <Td strong>
                      <a href={downloadUrl(`/api/sst-documents/${x.id}/download`, "admin")} className="hover:text-primary">{x.name}</a>
                      <div className="text-text-muted" style={fs("xs")}>{x.size}{x.notes ? ` · ${x.notes}` : ""}</div>
                    </Td>
                    <Td><Badge variant="primary">{x.tipo}</Badge></Td>
                    <Td muted>{x.empresa}</Td>
                    <Td muted>{x.valid_until}</Td>
                    <Td><Badge variant={x.status_variant} dot>{x.status}</Badge></Td>
                    <Td muted>{x.uploaded_at}<div style={fs("xs")}>{x.uploaded_by}</div></Td>
                    <Td><RowMenu items={[
                      { icon: Download, label: "Baixar", action: () => { location.href = downloadUrl(`/api/sst-documents/${x.id}/download`, "admin"); } },
                      { icon: Pencil, label: "Editar tipo e validade", action: () => setEditing(x) },
                      { icon: Trash2, label: "Excluir", action: () => setDeleting(x), danger: true },
                    ]} /></Td>
                  </Tr>
                ))}
              </Table>
            </Card>
            {uploading && <UploadModal tipos={d.tipos} companies={companies.data ?? []} defaultCompany={company}
              onClose={() => setUploading(false)} onDone={() => { setUploading(false); state.reload(); }} />}
            {editing && <EditModal doc={editing} tipos={d.tipos} onClose={() => setEditing(null)} onDone={() => { setEditing(null); state.reload(); }} />}
          </>
        );
      }}</Loader>
      {deleting && (
        <ConfirmModal title="Excluir documento" icon={<Trash2 className="w-6 h-6" strokeWidth={1.5} />} confirmLabel="Excluir"
          message={<>Excluir <strong className="text-foreground">{deleting.name}</strong> ({deleting.tipo}) de {deleting.empresa}?</>}
          warning="O arquivo é apagado do servidor e some também da Ficha da Empresa."
          onConfirm={remove} onClose={() => setDeleting(null)} />
      )}
    </div>
  );
}

function UploadModal({ tipos, companies, defaultCompany, onClose, onDone }: {
  tipos: string[]; companies: Company[]; defaultCompany: string; onClose: () => void; onDone: () => void;
}) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ company_id: defaultCompany, tipo: tipos[0], valid_until: "", notes: "" });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!file || !f.company_id) return;
    const form = new FormData();
    Object.entries(f).forEach(([k, v]) => form.append(k, v));
    form.append("file", file);
    setBusy(true);
    try {
      await api("admin").upload("/api/admin/sst-documents", form);
      toast("Documento enviado. O RH da empresa foi avisado.");
      onDone();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <Modal title="Enviar documento SST" onClose={onClose} width={520}
      footer={<><button onClick={onClose} className={BTN.ghost}>Cancelar</button>
        <button onClick={send} disabled={busy || !file || !f.company_id} className={BTN.primary}><Upload className="w-4 h-4" /> Enviar</button></>}>
      <div className="space-y-4">
        <Field label="Empresa">
          <select value={f.company_id} onChange={(e) => setF({ ...f, company_id: e.target.value })} className={INPUT}>
            <option value="">Selecione...</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.fantasia}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Tipo"><select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} className={INPUT}>{tipos.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Válido até (opcional)"><input type="date" value={f.valid_until} onChange={(e) => setF({ ...f, valid_until: e.target.value })} className={INPUT} /></Field>
        </div>
        <Field label="Observação (opcional)"><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={INPUT} maxLength={300} placeholder="Ex.: revisão anual, elaborado por..." /></Field>
        <div>
          <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button onClick={() => fileRef.current?.click()} className={`${BTN.secondary} w-full`}><Upload className="w-4 h-4" /> {file ? file.name : "Escolher arquivo (PDF, Word ou Excel, até 15MB)"}</button>
        </div>
      </div>
    </Modal>
  );
}

function EditModal({ doc, tipos, onClose, onDone }: { doc: SstDoc; tipos: string[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ tipo: doc.tipo, valid_until: doc.valid_until_iso, notes: doc.notes });
  const save = async () => {
    try {
      await api("admin").put(`/api/admin/sst-documents/${doc.id}`, f);
      toast("Documento atualizado");
      onDone();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <Modal title="Editar documento" subtitle={`${doc.name} · ${doc.empresa}`} onClose={onClose} width={480}
      footer={<><button onClick={onClose} className={BTN.ghost}>Cancelar</button><button onClick={save} className={BTN.primary}>Salvar</button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Tipo"><select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} className={INPUT}>{tipos.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Válido até"><input type="date" value={f.valid_until} onChange={(e) => setF({ ...f, valid_until: e.target.value })} className={INPUT} /></Field>
        </div>
        <Field label="Observação"><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={INPUT} maxLength={300} /></Field>
      </div>
    </Modal>
  );
}
