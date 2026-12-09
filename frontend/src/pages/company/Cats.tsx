/** E14 — CAT: o RH registra o acidente de trabalho; a ConsultService transmite o S-2210 ao eSocial. */
import { useState, type FormEvent } from "react";
import { Info, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { CatDetailModal, CatStatusBadge } from "../../components/CatDetail";
import {
  Badge, BTN, Card, ConfirmModal, EmptyRow, Field, fs, INPUT, Loader, Modal, PageHeader, R, SearchInput, Table, Td, TEXTAREA, Toggle, Tr,
} from "../../components/ui";
import { api } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Cat, Employee } from "../../lib/types";

const PARTES = ["Cabeça", "Olhos", "Face", "Pescoço", "Ombro", "Braço", "Cotovelo", "Antebraço", "Punho", "Mão", "Dedos da mão",
  "Tórax", "Abdome", "Costas / coluna", "Quadril", "Coxa", "Joelho", "Perna", "Tornozelo", "Pé", "Dedos do pé", "Múltiplas partes"];

type Form = {
  employee_id: string; tipo_cat: string; tipo_acidente: string; data_acidente: string; horas_trabalhadas: string; local: string;
  parte_corpo: string; lateralidade: string; agente_causador: string; descricao: string; houve_afastamento: boolean;
  registro_policial: boolean; atendimento_em: string; medico_nome: string; medico_crm: string; cid: string; diagnostico: string;
};
const EMPTY: Form = {
  employee_id: "", tipo_cat: "Inicial", tipo_acidente: "Típico", data_acidente: "", horas_trabalhadas: "", local: "", parte_corpo: "",
  lateralidade: "Não se aplica", agente_causador: "", descricao: "", houve_afastamento: false, registro_policial: false,
  atendimento_em: "", medico_nome: "", medico_crm: "", cid: "", diagnostico: "",
};
const dash = (v?: string) => (v && v !== "—" ? v : "");
/** "dd/mm/aaaa hh:mm" → "aaaa-mm-ddThh:mm" (para o input datetime-local) */
const toLocal = (v?: string) => {
  const m = dash(v).match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}` : "";
};

export function Cats() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [form, setForm] = useState<{ id?: number; f: Form } | null>(null);
  const [catId, setCatId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Cat | null>(null);
  const state = useApi<Cat[]>("company", "/api/company/cats");
  const cat = useApi<Cat>("company", catId ? `/api/company/cats/${catId}` : null);
  const list = (state.data ?? []).filter((c) => `${c.func} ${c.cpf} ${c.code}`.toLowerCase().includes(q.toLowerCase()));

  const edit = (c: Cat) => {
    setCatId(null);
    setForm({ id: c.id, f: {
      employee_id: String(c.employee_id), tipo_cat: c.tipo_cat, tipo_acidente: c.tipo_acidente, data_acidente: c.data_iso,
      horas_trabalhadas: dash(c.horas_trabalhadas), local: dash(c.local), parte_corpo: c.parte_corpo,
      lateralidade: dash(c.lateralidade) || "Não se aplica", agente_causador: dash(c.agente_causador), descricao: dash(c.descricao),
      houve_afastamento: c.afastamento, registro_policial: !!c.registro_policial, atendimento_em: toLocal(c.atendimento_em),
      medico_nome: dash(c.medico_nome), medico_crm: dash(c.medico_crm), cid: dash(c.cid), diagnostico: dash(c.diagnostico),
    } });
  };
  const remove = async () => {
    if (!deleting) return;
    try {
      await api("company").del(`/api/company/cats/${deleting.id}`);
      toast("CAT excluída");
      setDeleting(null);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <div>
      <PageHeader title="CAT" subtitle="Comunicação de Acidente de Trabalho">
        <SearchInput value={q} onChange={setQ} placeholder="Funcionário ou CPF..." />
        <button onClick={() => setForm({ f: EMPTY })} className={BTN.primary}><Plus className="w-4 h-4" strokeWidth={1.5} /> Registrar CAT</button>
      </PageHeader>
      <div className={`mb-6 p-4 bg-info/10 border border-info/20 flex gap-3 ${R}`}>
        <Info className="w-5 h-5 text-info flex-shrink-0 mt-0.5" strokeWidth={1.5} />
        <p className="text-info" style={fs("sm")}>
          Registre a CAT até o <strong>primeiro dia útil seguinte ao acidente</strong> (em caso de óbito, imediatamente).
          A ConsultService transmite o evento S-2210 ao eSocial e a situação aparece aqui.
        </p>
      </div>
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <Table headers={["CAT", "Acidentado", "Tipo", "Data do acidente", "Parte do corpo", "Prazo", "eSocial"]}>
            {list.length === 0 && <EmptyRow cols={7} text="Nenhuma CAT registrada" />}
            {list.map((c) => (
              <Tr key={c.id} onClick={() => setCatId(c.id)}>
                <Td muted>{c.code}</Td>
                <Td strong>{c.func}<div className="text-text-muted" style={fs("xs")}>{c.cargo}</div></Td>
                <Td><Badge variant="gray">{c.tipo_acidente}</Badge></Td>
                <Td muted>{c.data}</Td>
                <Td>{c.parte_corpo}{c.afastamento && <div className="text-warning" style={fs("xs")}>Com afastamento</div>}</Td>
                <Td muted>{c.prazo}</Td>
                <Td><CatStatusBadge cat={c} /></Td>
              </Tr>
            ))}
          </Table>
        </Card>
      )}</Loader>
      {catId && <CatDetailModal state={cat} onClose={() => setCatId(null)}
        footer={(c) => <>
          {!c.esocial_sent && <button onClick={() => { setCatId(null); setDeleting(c); }} className={`${BTN.ghost} !text-destructive mr-auto`}><Trash2 className="w-4 h-4" strokeWidth={1.5} /> Excluir</button>}
          <button onClick={() => setCatId(null)} className={BTN.ghost}>Fechar</button>
          {!c.esocial_sent && <button onClick={() => edit(c)} className={BTN.outline}><Pencil className="w-4 h-4" strokeWidth={1.5} /> Editar</button>}
        </>} />}
      {form && <CatForm id={form.id} initial={form.f} onClose={() => setForm(null)} onSaved={(c) => { setForm(null); state.reload(); setCatId(c.id); }} />}
      {deleting && (
        <ConfirmModal title="Excluir CAT" icon={<Trash2 className="w-6 h-6" strokeWidth={1.5} />} confirmLabel="Excluir"
          message={<>Excluir a <strong className="text-foreground">{deleting.code}</strong> de {deleting.func}?</>}
          warning="Use só para registros feitos por engano. Ela ainda não foi transmitida ao eSocial."
          onConfirm={remove} onClose={() => setDeleting(null)} />
      )}
    </div>
  );
}

function CatForm({ id, initial, onClose, onSaved }: { id?: number; initial: Form; onClose: () => void; onSaved: (c: Cat) => void }) {
  const toast = useToast();
  const [f, setF] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const employees = useApi<Employee[]>("company", "/api/company/employees");
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, employee_id: Number(f.employee_id), atendimento_em: f.atendimento_em || null,
        lateralidade: f.lateralidade === "Não se aplica" ? null : f.lateralidade };
      const c = id ? await api("company").put<Cat>(`/api/company/cats/${id}`, body) : await api("company").post<Cat>("/api/company/cats", body);
      toast(id ? "CAT atualizada" : "CAT registrada. A ConsultService foi avisada para transmitir o S-2210.");
      onSaved(c);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  return (
    <Modal title={id ? "Editar CAT" : "Registrar CAT"} subtitle="Os campos com * são obrigatórios no S-2210" onClose={onClose} width={760}
      icon={<div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center"><TriangleAlert className="w-5 h-5 text-destructive" strokeWidth={1.5} /></div>}>
      <form onSubmit={submit} className="space-y-5">
        <section className="space-y-4">
          <h4 style={fs("sm", "semibold")}>Acidentado</h4>
          <Field label="Funcionário *">
            <select required value={f.employee_id} onChange={(e) => set("employee_id", e.target.value)} className={INPUT}>
              <option value="">Selecione...</option>
              {employees.data?.filter((e) => e.status !== "Desligado" || String(e.id) === f.employee_id)
                .map((e) => <option key={e.id} value={e.id}>{e.name} · {e.cpf} · {e.cargo}</option>)}
            </select>
          </Field>
        </section>
        <section className="space-y-4">
          <h4 style={fs("sm", "semibold")}>Acidente</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Tipo de CAT *"><select value={f.tipo_cat} onChange={(e) => set("tipo_cat", e.target.value)} className={INPUT}><option>Inicial</option><option>Reabertura</option><option>Óbito</option></select></Field>
            <Field label="Tipo de acidente *"><select value={f.tipo_acidente} onChange={(e) => set("tipo_acidente", e.target.value)} className={INPUT}><option>Típico</option><option>Trajeto</option><option>Doença ocupacional</option></select></Field>
            <Field label="Data e hora *"><input required type="datetime-local" max={now} value={f.data_acidente} onChange={(e) => set("data_acidente", e.target.value)} className={INPUT} /></Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Horas trabalhadas antes" className="sm:col-span-1"><input type="time" value={f.horas_trabalhadas} onChange={(e) => set("horas_trabalhadas", e.target.value)} className={INPUT} /></Field>
            <Field label="Local do acidente *" className="sm:col-span-2"><input required minLength={2} value={f.local} onChange={(e) => set("local", e.target.value)} className={INPUT} placeholder="Ex.: Galpão 2, linha de montagem" /></Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Parte do corpo atingida *">
              <input required list="cat-partes" value={f.parte_corpo} onChange={(e) => set("parte_corpo", e.target.value)} className={INPUT} />
              <datalist id="cat-partes">{PARTES.map((p) => <option key={p} value={p} />)}</datalist>
            </Field>
            <Field label="Lateralidade"><select value={f.lateralidade} onChange={(e) => set("lateralidade", e.target.value)} className={INPUT}><option>Não se aplica</option><option>Esquerda</option><option>Direita</option><option>Ambas</option></select></Field>
            <Field label="Agente causador *"><input required minLength={2} value={f.agente_causador} onChange={(e) => set("agente_causador", e.target.value)} className={INPUT} placeholder="Ex.: máquina, queda, ferramenta" /></Field>
          </div>
          <Field label="Descrição do acidente *"><textarea required minLength={10} rows={3} value={f.descricao} onChange={(e) => set("descricao", e.target.value)} className={TEXTAREA} placeholder="O que aconteceu, como e em que atividade" /></Field>
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-3" style={fs("sm")}><Toggle checked={f.houve_afastamento} onChange={(v) => set("houve_afastamento", v)} /> Houve afastamento</label>
            <label className="flex items-center gap-3" style={fs("sm")}><Toggle checked={f.registro_policial} onChange={(v) => set("registro_policial", v)} /> Houve registro policial</label>
          </div>
        </section>
        <section className="space-y-4">
          <h4 style={fs("sm", "semibold")}>Atestado médico <span className="text-text-muted" style={fs("xs")}>(do atendimento após o acidente)</span></h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Data e hora do atendimento"><input type="datetime-local" max={now} value={f.atendimento_em} onChange={(e) => set("atendimento_em", e.target.value)} className={INPUT} /></Field>
            <Field label="Médico"><input value={f.medico_nome} onChange={(e) => set("medico_nome", e.target.value)} className={INPUT} /></Field>
            <Field label="CRM"><input value={f.medico_crm} onChange={(e) => set("medico_crm", e.target.value)} className={INPUT} placeholder="CRM/SP 123456" /></Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="CID"><input value={f.cid} onChange={(e) => set("cid", e.target.value)} className={INPUT} maxLength={10} placeholder="S61.9" /></Field>
            <Field label="Diagnóstico" className="sm:col-span-2"><input value={f.diagnostico} onChange={(e) => set("diagnostico", e.target.value)} className={INPUT} /></Field>
          </div>
        </section>
        <div className="flex justify-end gap-3 pt-2 border-t border-border">
          <button type="button" onClick={onClose} className={BTN.ghost}>Cancelar</button>
          <button type="submit" disabled={busy} className={BTN.primary}>{id ? "Salvar alterações" : "Registrar CAT"}</button>
        </div>
      </form>
    </Modal>
  );
}
