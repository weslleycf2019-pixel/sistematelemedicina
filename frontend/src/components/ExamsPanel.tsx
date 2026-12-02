/**
 * Exames complementares de um funcionário (audiometria, hemograma...): lista, cadastro, edição e exclusão.
 * Usado no Portal da Empresa (modal a partir da lista de funcionários) e na ficha do funcionário no Admin.
 */
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { api, type Portal } from "../lib/api";
import { useApi, useToast } from "../lib/hooks";
import type { Exam } from "../lib/types";
import { Badge, BTN, ConfirmModal, Field, fs, INPUT, Modal } from "./ui";

const COMMON = ["Audiometria", "Acuidade visual", "Espirometria", "Hemograma completo", "Glicemia de jejum",
  "Raio-X de tórax", "Eletrocardiograma", "Eletroencefalograma", "Avaliação psicossocial", "Toxicológico"];

type Form = { id?: number; name: string; performed_at: string; result: string; valid_until: string };
const EMPTY: Form = { name: "", performed_at: "", result: "", valid_until: "" };

/** Validade padrão: 1 ano depois da realização (o usuário pode mudar). */
function plusOneYear(iso: string) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00");
  d.setFullYear(d.getFullYear() + 1);
  return d.toLocaleDateString("sv-SE");
}

export function ExamsPanel({ portal, employeeId, onChanged }: { portal: Extract<Portal, "admin" | "company">; employeeId: number; onChanged?: () => void }) {
  const toast = useToast();
  const base = `/api/${portal}`;
  const state = useApi<Exam[]>(portal, `${base}/employees/${employeeId}/exams`);
  const [form, setForm] = useState<Form | null>(null);
  const [removing, setRemoving] = useState<Exam | null>(null);
  const [busy, setBusy] = useState(false);
  const today = new Date().toLocaleDateString("sv-SE");

  const done = (msg: string) => { toast(msg); state.reload(); onChanged?.(); };
  const save = async () => {
    if (!form) return;
    setBusy(true);
    const body = { name: form.name.trim(), performed_at: form.performed_at || null, result: form.result || null, valid_until: form.valid_until || null };
    try {
      if (form.id) await api(portal).put(`${base}/exams/${form.id}`, body);
      else await api(portal).post(`${base}/employees/${employeeId}/exams`, body);
      setForm(null);
      done(form.id ? "Exame atualizado" : "Exame registrado");
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try { await api(portal).del(`${base}/exams/${removing.id}`); setRemoving(null); done("Exame excluído"); }
    catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  const exams = state.data ?? [];
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h4 style={fs("sm", "semibold")}>Exames Complementares</h4>
        <button onClick={() => setForm({ ...EMPTY })} className={`${BTN.outline} h-8 px-3`} style={fs("xs")}><Plus className="w-3.5 h-3.5" /> Registrar exame</button>
      </div>
      {state.error && <p className="text-destructive" style={fs("sm")}>{state.error}</p>}
      {state.data && exams.length === 0 && <p className="text-text-muted" style={fs("sm")}>Nenhum exame complementar registrado.</p>}
      {exams.map((x) => (
        <div key={x.id} className="flex items-center justify-between gap-3 py-2 border-b border-border last:border-0">
          <div className="min-w-0">
            <p style={fs("sm", "medium")}>{x.name}</p>
            <p className="text-text-muted truncate" style={fs("xs")}>{x.date === "—" ? "Data não informada" : `Realizado em ${x.date}`} — {x.result}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Badge variant={x.ok ? "success" : x.valid === "—" ? "gray" : "danger"}>{x.ok ? `Válido até ${x.valid}` : x.valid === "—" ? "Sem validade" : `Vencido em ${x.valid}`}</Badge>
            <button title="Editar" onClick={() => setForm({ id: x.id, name: x.name, performed_at: x.performed_at, result: x.result_raw, valid_until: x.valid_until })} className="p-1 text-text-muted hover:text-primary"><Pencil className="w-4 h-4" strokeWidth={1.5} /></button>
            <button title="Excluir" onClick={() => setRemoving(x)} className="p-1 text-text-muted hover:text-destructive"><Trash2 className="w-4 h-4" strokeWidth={1.5} /></button>
          </div>
        </div>
      ))}

      {form && (
        <Modal title={form.id ? "Editar exame complementar" : "Registrar exame complementar"} onClose={() => setForm(null)} width={460}
          footer={<><button onClick={() => setForm(null)} className={BTN.ghost}>Cancelar</button>
            <button onClick={save} disabled={busy || form.name.trim().length < 2} className={BTN.primary}>Salvar</button></>}>
          <div className="space-y-4">
            <Field label="Exame *">
              <input list="exam-names" autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={INPUT} placeholder="Ex: Audiometria" />
              <datalist id="exam-names">{COMMON.map((n) => <option key={n} value={n} />)}</datalist>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data de realização">
                <input type="date" max={today} value={form.performed_at} className={INPUT}
                  onChange={(e) => setForm({ ...form, performed_at: e.target.value, valid_until: form.valid_until || plusOneYear(e.target.value) })} />
              </Field>
              <Field label="Válido até"><input type="date" min={form.performed_at || undefined} value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} className={INPUT} /></Field>
            </div>
            <Field label="Resultado"><input value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} className={INPUT} placeholder="Ex: Normal, Alterado — perda leve à esquerda" /></Field>
            <p className="text-text-muted" style={fs("xs")}>A validade é sugerida para 1 ano; ajuste conforme o PCMSO da empresa.</p>
          </div>
        </Modal>
      )}
      {removing && (
        <ConfirmModal title="Excluir exame" icon={<Trash2 className="w-6 h-6" strokeWidth={1.5} />} busy={busy} confirmLabel="Excluir"
          message={<>Excluir o exame <strong className="text-foreground">{removing.name}</strong>{removing.date !== "—" ? ` de ${removing.date}` : ""}?</>}
          onConfirm={remove} onClose={() => setRemoving(null)} />
      )}
    </div>
  );
}
