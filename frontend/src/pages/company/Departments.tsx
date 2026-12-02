import { useState } from "react";
import { ChevronDown, ChevronRight, PenLine, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { Badge, BTN, Card, ConfirmModal, Field, fs, INPUT, Loader, Modal, PageHeader, RC, RowMenu } from "../../components/ui";
import { api } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Risk } from "../../lib/types";

type Position = { id: number; cargo: string; cbo: string; employees: number; risks: Risk[] };
type Dept = { id: number; name: string; employees: number; positions: Position[] };

export function Departments() {
  const toast = useToast();
  const state = useApi<Dept[]>("company", "/api/company/departments");
  const allRisks = useApi<Risk[]>("company", "/api/company/risks");
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [newDept, setNewDept] = useState<string | null>(null);
  const [newPos, setNewPos] = useState<{ dept: Dept; name: string; cbo: string } | null>(null);
  const [editRisks, setEditRisks] = useState<{ dept: Dept; pos: Position; selected: Risk[] } | null>(null);
  const [renameDept, setRenameDept] = useState<{ dept: Dept; name: string } | null>(null);
  const [editPos, setEditPos] = useState<{ pos: Position; name: string; cbo: string; department_id: number } | null>(null);
  const [removing, setRemoving] = useState<{ kind: "departments" | "positions"; id: number; label: string } | null>(null);

  const toggle = (id: number) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast(ok); state.reload(); return true; } catch (e) { toast((e as Error).message, "error"); return false; }
  };
  const createDept = async () => {
    if (await run(() => api("company").post("/api/company/departments", { name: newDept }), "Departamento criado")) setNewDept(null);
  };
  const createPos = async () => {
    if (newPos && await run(() => api("company").post(`/api/company/departments/${newPos.dept.id}/positions`, { name: newPos.name, cbo: newPos.cbo }), "Cargo adicionado")) {
      setOpen((s) => new Set(s).add(newPos.dept.id));
      setNewPos(null);
    }
  };
  const saveRisks = async () => {
    if (editRisks && await run(() => api("company").put(`/api/company/positions/${editRisks.pos.id}/risks`, { risk_ids: editRisks.selected.map((r) => r.id) }), "Riscos salvos")) setEditRisks(null);
  };
  const saveDept = async () => {
    if (renameDept && await run(() => api("company").put(`/api/company/departments/${renameDept.dept.id}`, { name: renameDept.name.trim() }), "Departamento renomeado")) setRenameDept(null);
  };
  const savePos = async () => {
    if (editPos && await run(() => api("company").put(`/api/company/positions/${editPos.pos.id}`, { name: editPos.name.trim(), cbo: editPos.cbo.trim(), department_id: editPos.department_id }), "Cargo atualizado")) {
      setOpen((s) => new Set(s).add(editPos.department_id));
      setEditPos(null);
    }
  };
  const remove = async () => {
    if (removing && await run(() => api("company").del(`/api/company/${removing.kind}/${removing.id}`), removing.kind === "departments" ? "Departamento excluído" : "Cargo excluído")) setRemoving(null);
  };
  const flip = (r: Risk) => editRisks && setEditRisks({ ...editRisks, selected: editRisks.selected.some((x) => x.id === r.id) ? editRisks.selected.filter((x) => x.id !== r.id) : [...editRisks.selected, r] });

  return (
    <div>
      <PageHeader title="Departamentos e Cargos">
        <button onClick={() => setNewDept("")} className={BTN.primary}><Plus className="w-4 h-4" strokeWidth={1.5} /> Novo Departamento</button>
      </PageHeader>
      <Loader state={state}>{(depts) => (
        <div className="space-y-3">
          {depts.map((d) => (
            <Card key={d.id} className="overflow-hidden">
              <div className="flex items-center hover:bg-surface-hover transition-colors">
                <button onClick={() => toggle(d.id)} className="flex-1 p-4 flex items-center gap-3 text-left">
                  {open.has(d.id) ? <ChevronDown className="w-5 h-5 text-text-muted" /> : <ChevronRight className="w-5 h-5 text-text-muted" />}
                  <h3>{d.name}</h3>
                  <span className="text-text-muted" style={fs("sm", "normal")}>{d.employees} funcionários · {d.positions.length} cargos</span>
                </button>
                <div className="pr-3">
                  <RowMenu items={[
                    { icon: PenLine, label: "Renomear", action: () => setRenameDept({ dept: d, name: d.name }) },
                    { icon: Trash2, label: "Excluir departamento", danger: true, action: () => setRemoving({ kind: "departments", id: d.id, label: `o departamento ${d.name}${d.positions.length ? ` e seus ${d.positions.length} cargo(s)` : ""}` }) },
                  ]} />
                </div>
              </div>
              {open.has(d.id) && (
                <div className="border-t border-border">
                  {d.positions.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead><tr className="bg-table-header-bg">{["Cargo", "CBO", "Funcionários", "Riscos Vinculados", ""].map((h) => <th key={h} className="text-left px-4 py-2 text-table-header-text uppercase tracking-wider" style={fs("xs", "semibold")}>{h}</th>)}</tr></thead>
                        <tbody>
                          {d.positions.map((p) => (
                            <tr key={p.id} className="border-b border-border last:border-0" style={{ height: "var(--table-row-height)" }}>
                              <td className="px-4" style={fs("sm", "medium")}>{p.cargo}</td>
                              <td className="px-4 text-text-secondary" style={fs("sm")}>{p.cbo}</td>
                              <td className="px-4" style={fs("sm")}>{p.employees}</td>
                              <td className="px-4"><div className="flex flex-wrap gap-1">{p.risks.length ? p.risks.map((r) => <Badge key={r.id} variant={r.type}>{r.name}</Badge>) : <span className="text-text-muted" style={fs("xs")}>Nenhum risco vinculado</span>}</div></td>
                              <td className="px-4">
                                <div className="flex items-center gap-3 justify-end">
                                  <button onClick={() => setEditRisks({ dept: d, pos: p, selected: [...p.risks] })} className="text-primary hover:underline flex items-center gap-1 whitespace-nowrap" style={fs("sm", "normal")}><ShieldAlert className="w-3.5 h-3.5" /> Editar Riscos</button>
                                  <RowMenu items={[
                                    { icon: PenLine, label: "Editar cargo", action: () => setEditPos({ pos: p, name: p.cargo, cbo: p.cbo === "—" ? "" : p.cbo, department_id: d.id }) },
                                    { icon: Trash2, label: "Excluir cargo", danger: true, action: () => setRemoving({ kind: "positions", id: p.id, label: `o cargo ${p.cargo}` }) },
                                  ]} />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : <div className="px-4 py-6 text-center text-text-muted" style={fs("sm")}>Nenhum cargo cadastrado neste departamento.</div>}
                  <div className="p-3 border-t border-border">
                    <button onClick={() => setNewPos({ dept: d, name: "", cbo: "" })} className={`${BTN.secondary} h-8 px-3`} style={fs("sm")}><Plus className="w-3.5 h-3.5" /> Novo Cargo</button>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}</Loader>

      {newDept !== null && (
        <Modal title="Novo Departamento" onClose={() => setNewDept(null)} width={440}
          footer={<><button onClick={() => setNewDept(null)} className={BTN.ghost}>Cancelar</button><button onClick={createDept} disabled={!newDept.trim()} className={BTN.primary}>Criar Departamento</button></>}>
          <Field label="Nome do Departamento *"><input autoFocus value={newDept} onChange={(e) => setNewDept(e.target.value)} className={INPUT} placeholder="Ex: Recursos Humanos" /></Field>
        </Modal>
      )}
      {newPos && (
        <Modal title="Novo Cargo" subtitle={`Departamento: ${newPos.dept.name}`} onClose={() => setNewPos(null)} width={440}
          footer={<><button onClick={() => setNewPos(null)} className={BTN.ghost}>Cancelar</button><button onClick={createPos} disabled={!newPos.name.trim()} className={BTN.primary}>Adicionar Cargo</button></>}>
          <div className="space-y-4">
            <Field label="Nome do Cargo *"><input autoFocus value={newPos.name} onChange={(e) => setNewPos({ ...newPos, name: e.target.value })} className={INPUT} placeholder="Ex: Técnico de Segurança" /></Field>
            <Field label="CBO"><input value={newPos.cbo} onChange={(e) => setNewPos({ ...newPos, cbo: e.target.value })} className={INPUT} placeholder="Ex: 3516-05" /></Field>
          </div>
        </Modal>
      )}
      {renameDept && (
        <Modal title="Renomear Departamento" onClose={() => setRenameDept(null)} width={440}
          footer={<><button onClick={() => setRenameDept(null)} className={BTN.ghost}>Cancelar</button><button onClick={saveDept} disabled={renameDept.name.trim().length < 2} className={BTN.primary}>Salvar</button></>}>
          <Field label="Nome do Departamento *"><input autoFocus value={renameDept.name} onChange={(e) => setRenameDept({ ...renameDept, name: e.target.value })} className={INPUT} /></Field>
        </Modal>
      )}
      {editPos && (
        <Modal title="Editar Cargo" onClose={() => setEditPos(null)} width={440}
          footer={<><button onClick={() => setEditPos(null)} className={BTN.ghost}>Cancelar</button><button onClick={savePos} disabled={editPos.name.trim().length < 2} className={BTN.primary}>Salvar</button></>}>
          <div className="space-y-4">
            <Field label="Nome do Cargo *"><input autoFocus value={editPos.name} onChange={(e) => setEditPos({ ...editPos, name: e.target.value })} className={INPUT} /></Field>
            <Field label="CBO"><input value={editPos.cbo} onChange={(e) => setEditPos({ ...editPos, cbo: e.target.value })} className={INPUT} placeholder="Ex: 3516-05" /></Field>
            <Field label="Departamento">
              <select value={editPos.department_id} onChange={(e) => setEditPos({ ...editPos, department_id: Number(e.target.value) })} className={INPUT}>
                {state.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            {editPos.pos.employees > 0 && <p className="text-text-muted" style={fs("xs")}>Os {editPos.pos.employees} funcionário(s) deste cargo acompanham a mudança.</p>}
          </div>
        </Modal>
      )}
      {removing && (
        <ConfirmModal title="Confirmar exclusão" icon={<Trash2 className="w-6 h-6" strokeWidth={1.5} />} confirmLabel="Excluir"
          message={<>Excluir {removing.label}?</>}
          warning="Só é possível excluir se nenhum funcionário (nem desligado) estiver no cargo. Se houver, mude o cargo deles antes."
          onConfirm={remove} onClose={() => setRemoving(null)} />
      )}
      {editRisks && (
        <Modal title="Editar Riscos Ocupacionais" subtitle={`${editRisks.pos.cargo} — ${editRisks.dept.name}`} onClose={() => setEditRisks(null)} width={500}
          footer={<><button onClick={() => setEditRisks(null)} className={BTN.ghost}>Cancelar</button><button onClick={saveRisks} className={BTN.primary}>Salvar Riscos</button></>}>
          <p className="text-text-secondary mb-4" style={fs("sm")}>Selecione os riscos ocupacionais vinculados a este cargo:</p>
          <div className="grid grid-cols-2 gap-2">
            {allRisks.data?.map((r) => {
              const on = editRisks.selected.some((x) => x.id === r.id);
              return (
                <button key={r.id} onClick={() => flip(r)} className={`p-3 border text-left flex items-center gap-2 transition-all ${RC} ${on ? "border-primary bg-primary-subtle/20" : "border-border bg-card hover:border-border-hover"}`}>
                  <div className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${on ? "bg-primary border-primary" : "border-border"}`}>{on && <span className="text-primary-foreground" style={{ fontSize: 10 }}>✓</span>}</div>
                  <Badge variant={r.type}>{r.name}</Badge>
                </button>
              );
            })}
          </div>
          {editRisks.selected.length > 0 && (
            <div className="mt-4 pt-3 border-t border-border">
              <p className="text-text-secondary mb-2" style={fs("xs")}>Riscos selecionados ({editRisks.selected.length}):</p>
              <div className="flex flex-wrap gap-1.5">
                {editRisks.selected.map((r) => (
                  <span key={r.id} className="inline-flex items-center gap-1"><Badge variant={r.type}>{r.name}</Badge>
                    <button onClick={() => flip(r)} className="text-text-muted hover:text-destructive"><Trash2 className="w-3 h-3" /></button></span>
                ))}
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
