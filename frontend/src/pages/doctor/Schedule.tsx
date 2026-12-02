/** Minha Agenda: disponibilidade semanal (blocos por dia) e exceções. */
import { useEffect, useState } from "react";
import { AlertTriangle, CircleCheckBig, Clock, PenLine, Plus, Save, Trash2 } from "lucide-react";
import { BTN, Card, Field, fs, INPUT, Loader, Modal, R } from "../../components/ui";
import { api } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";

type Block = { start: string; end: string };
type Data = { days: Record<string, Block[]>; exceptions: { id: number; date: string; reason: string; type: string }[] };
const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const HOURS = Array.from({ length: 14 }, (_, i) => `${String(i + 7).padStart(2, "0")}:00`);
const SLOTS = Array.from({ length: 29 }, (_, i) => `${String(Math.floor(i / 2) + 7).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export function Schedule() {
  const toast = useToast();
  const state = useApi<Data>("doctor", "/api/doctor/schedule");
  const [days, setDays] = useState<Record<string, Block[]>>({});
  const [dirty, setDirty] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [editing, setEditing] = useState<{ day: string; blocks: Block[] } | null>(null);
  const [exc, setExc] = useState<{ date: string; reason: string; all: boolean; start: string; end: string } | null>(null);
  const [deleting, setDeleting] = useState<Data["exceptions"][number] | null>(null);

  useEffect(() => { if (state.data) setDays(state.data.days); }, [state.data]);

  const saveAll = async () => {
    try {
      await api("doctor").put("/api/doctor/schedule", { days });
      setDirty(false);
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2500);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const applyDay = () => {
    if (!editing) return;
    setDays({ ...days, [editing.day]: editing.blocks.filter((b) => b.start < b.end) });
    setEditing(null);
    setDirty(true);
  };
  const addException = async () => {
    if (!exc) return;
    try {
      await api("doctor").post("/api/doctor/exceptions", { date: exc.date, reason: exc.reason, all_day: exc.all, start: exc.start, end: exc.end });
      setExc(null);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const removeException = async () => {
    if (!deleting) return;
    await api("doctor").del(`/api/doctor/exceptions/${deleting.id}`);
    setDeleting(null);
    state.reload();
  };
  const covered = (day: string, hour: string) => (days[day] ?? []).some((b) => hour >= b.start.slice(0, 2) + ":00" && hour < b.end);

  return (
    <Loader state={state}>{(d) => (
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-3">
          <div><h1 style={fs("display", "bold")}>Minha Agenda</h1><p className="text-text-secondary" style={fs("sm")}>Configure seus horários de atendimento</p></div>
          <div className="flex items-center gap-3">
            {savedMsg && <span className="flex items-center gap-1.5 text-success" style={fs("sm")}><CircleCheckBig className="w-4 h-4" /> Horários salvos com sucesso</span>}
            <button onClick={saveAll} disabled={!dirty} className={BTN.primary}><Save className="w-4 h-4" /> Salvar Horários</button>
          </div>
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Card className="xl:col-span-2 overflow-hidden">
            <div className="px-5 py-3 border-b border-border flex items-center justify-between">
              <h3 className="flex items-center gap-2"><Clock className="w-4 h-4 text-text-muted" /> Visão Semanal</h3>
              <p className="text-text-muted" style={fs("xs")}>Clique em um dia para editar horários</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead><tr className="bg-table-header-bg"><th className="w-16" />
                  {DAYS.map((day) => <th key={day} onClick={() => setEditing({ day, blocks: [...(days[day] ?? [])] })} className="px-2 py-2.5 text-center cursor-pointer hover:bg-primary-subtle/30 text-table-header-text" style={fs("xs", "semibold")}>{day}</th>)}
                </tr></thead>
                <tbody>
                  {HOURS.map((h) => (
                    <tr key={h} className="border-b border-border">
                      <td className="px-3 py-1 text-text-muted text-right" style={fs("xs")}>{h}</td>
                      {DAYS.map((day) => (
                        <td key={day} className="px-1 py-1 cursor-pointer" onClick={() => setEditing({ day, blocks: [...(days[day] ?? [])] })}>
                          <div className={`h-6 rounded-[2px] transition-colors ${covered(day, h) ? "bg-primary/20 hover:bg-primary/30 border border-primary/30" : "hover:bg-surface-hover"}`} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 border-t border-border flex items-center gap-4">
              <div className="flex items-center gap-1.5"><div className="w-4 h-3 bg-primary/20 border border-primary/30 rounded-[2px]" /><span className="text-text-muted" style={fs("xs")}>Disponível</span></div>
              <div className="flex items-center gap-1.5"><div className="w-4 h-3 bg-card border border-border rounded-[2px]" /><span className="text-text-muted" style={fs("xs")}>Indisponível</span></div>
            </div>
          </Card>
          <div className="space-y-5">
            <Card className="p-5">
              <h3 className="mb-3">Configuração Padrão</h3>
              {DAYS.map((day) => (
                <div key={day} onClick={() => setEditing({ day, blocks: [...(days[day] ?? [])] })} className="flex items-center justify-between py-2 border-b border-border last:border-0 cursor-pointer hover:bg-surface-hover px-2 -mx-2">
                  <span style={fs("sm", "medium")}>{day}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-text-secondary" style={fs("sm")}>{days[day]?.length ? days[day].map((b) => `${b.start}–${b.end}`).join(", ") : <span className="text-text-muted">Indisponível</span>}</span>
                    <PenLine className="w-3.5 h-3.5 text-text-muted" />
                  </div>
                </div>
              ))}
              {dirty && <div className={`mt-3 p-2 bg-warning/10 border border-warning/20 flex items-center gap-2 ${R}`}><AlertTriangle className="w-3.5 h-3.5 text-warning" /><span className="text-warning" style={fs("xs")}>Alterações não salvas</span></div>}
            </Card>
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3>Exceções</h3>
                <button onClick={() => setExc({ date: "", reason: "", all: true, start: "14:00", end: "16:00" })} className={`${BTN.outline} h-8 px-3`} style={fs("sm")}><Plus className="w-3.5 h-3.5" /> Adicionar</button>
              </div>
              {d.exceptions.length === 0 && <p className="text-text-muted py-4 text-center" style={fs("sm")}>Nenhuma exceção configurada</p>}
              {d.exceptions.map((x) => (
                <div key={x.id} className="flex items-center justify-between py-2.5 border-b border-border last:border-0">
                  <div><p style={fs("sm", "medium")}>{x.date} — {x.reason}</p><p className="text-text-muted" style={fs("xs")}>{x.type}</p></div>
                  <button onClick={() => setDeleting(x)} className="text-destructive hover:bg-destructive/10 p-1.5 rounded"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </Card>
          </div>
        </div>

        {editing && (
          <Modal title={`Editar Horários — ${editing.day}`} subtitle="Defina os blocos de disponibilidade" onClose={() => setEditing(null)} width={460}
            footer={<><button onClick={() => setEditing(null)} className={BTN.ghost}>Cancelar</button><button onClick={applyDay} className={BTN.primary}>Salvar</button></>}>
            {editing.blocks.length === 0 && <div className="text-center py-6"><p className="text-text-muted" style={fs("sm")}>Nenhum horário configurado para {editing.day}</p><p className="text-text-muted" style={fs("xs")}>Adicione um bloco de horário abaixo</p></div>}
            <div className="space-y-3">
              {editing.blocks.map((b, i) => (
                <div key={i} className="flex items-center gap-3">
                  {(["start", "end"] as const).map((k) => (
                    <div key={k} className="flex-1">
                      <label className="block mb-1 text-text-muted" style={fs("xs", "normal")}>{k === "start" ? "Início" : "Fim"}</label>
                      <select value={b[k]} onChange={(e) => setEditing({ ...editing, blocks: editing.blocks.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} className={INPUT}>
                        {SLOTS.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </div>
                  ))}
                  <button onClick={() => setEditing({ ...editing, blocks: editing.blocks.filter((_, j) => j !== i) })} className="text-destructive hover:bg-destructive/10 p-1.5 rounded mt-5"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
            <button onClick={() => setEditing({ ...editing, blocks: [...editing.blocks, { start: "08:00", end: "12:00" }] })}
              className={`mt-4 w-full h-10 border border-dashed border-border text-text-secondary hover:bg-surface-hover hover:border-primary flex items-center justify-center gap-2 ${R}`} style={fs("sm")}>
              <Plus className="w-4 h-4" /> Adicionar Bloco
            </button>
          </Modal>
        )}
        {exc && (
          <Modal title="Nova Exceção" onClose={() => setExc(null)} width={440}
            footer={<><button onClick={() => setExc(null)} className={BTN.ghost}>Cancelar</button><button onClick={addException} disabled={!exc.date || !exc.reason} className={BTN.primary}>Adicionar</button></>}>
            <div className="space-y-4">
              <Field label="Data *"><input autoFocus value={exc.date} onChange={(e) => setExc({ ...exc, date: e.target.value })} placeholder="DD/MM/AAAA" className={INPUT} /></Field>
              <Field label="Motivo *"><input value={exc.reason} onChange={(e) => setExc({ ...exc, reason: e.target.value })} placeholder="Ex: Consulta médica, Congresso" className={INPUT} /></Field>
              <Field label="Tipo de bloqueio">
                <div className="flex items-center gap-3 mt-1" style={fs("sm", "normal")}>
                  <label className="flex items-center gap-2 cursor-pointer font-normal"><input type="radio" checked={exc.all} onChange={() => setExc({ ...exc, all: true })} className="accent-primary" />Dia inteiro</label>
                  <label className="flex items-center gap-2 cursor-pointer font-normal"><input type="radio" checked={!exc.all} onChange={() => setExc({ ...exc, all: false })} className="accent-primary" />Horário específico</label>
                </div>
              </Field>
              {!exc.all && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Início"><select value={exc.start} onChange={(e) => setExc({ ...exc, start: e.target.value })} className={INPUT}>{SLOTS.map((s) => <option key={s}>{s}</option>)}</select></Field>
                  <Field label="Fim"><select value={exc.end} onChange={(e) => setExc({ ...exc, end: e.target.value })} className={INPUT}>{SLOTS.map((s) => <option key={s}>{s}</option>)}</select></Field>
                </div>
              )}
            </div>
          </Modal>
        )}
        {deleting && (
          <Modal title="Excluir Exceção" onClose={() => setDeleting(null)} width={400}
            footer={<><button onClick={() => setDeleting(null)} className={BTN.ghost}>Cancelar</button><button onClick={removeException} className={BTN.danger}>Excluir</button></>}>
            <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-4"><Trash2 className="w-6 h-6 text-destructive" /></div>
            <p className="text-center text-text-secondary mb-3" style={fs("sm")}>Tem certeza que deseja excluir esta exceção?</p>
            <div className={`bg-surface-hover p-3 text-center ${R}`}><p style={fs("sm", "medium")}>{deleting.date} — {deleting.reason}</p><p className="text-text-muted" style={fs("xs")}>{deleting.type}</p></div>
          </Modal>
        )}
      </div>
    )}</Loader>
  );
}
