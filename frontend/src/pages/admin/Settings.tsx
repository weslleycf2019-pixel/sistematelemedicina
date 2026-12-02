import { useEffect, useState } from "react";
import { Pencil, Plus, Save, Trash2, Upload } from "lucide-react";
import { Badge, BTN, Card, ConfirmModal, Field, fs, INPUT, Loader, Modal, R, RowMenu, Toggle } from "../../components/ui";
import { api, inviteMessage } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";

type Data = {
  values: Record<string, string>;
  admins: { n: string; e: string; a: string }[];
  risks: { id: number; n: string; t: string; c: string; ex: string; v: string }[];
};
const NOTIFS = [
  ["notify_24h", "Lembrete 24h antes"], ["notify_1h", "Lembrete 1h antes"], ["notify_doctor_15min", "Notificar médico 15min antes"],
  ["notify_company_aso", "Notificar empresa quando ASO emitido"], ["alert_overdue", "Alerta de periódicos vencidos"],
];

export function SettingsPage() {
  const toast = useToast();
  const state = useApi<Data>("admin", "/api/admin/settings");
  const [v, setV] = useState<Record<string, string>>({});
  const [email, setEmail] = useState("");
  const [newRisk, setNewRisk] = useState<{ id?: number; name: string; tipo: string; codigo_esocial: string; exames: string } | null>(null);
  const [removingRisk, setRemovingRisk] = useState<Data["risks"][number] | null>(null);
  useEffect(() => { if (state.data) setV(state.data.values); }, [state.data]);
  const set = (k: string, val: string) => setV((x) => ({ ...x, [k]: val }));

  const save = async () => {
    try { await api("admin").put("/api/admin/settings", { values: v }); toast("Configurações salvas"); } catch (e) { toast((e as Error).message, "error"); }
  };
  const invite = async () => {
    try {
      const r = await api("admin").post<{ temp_password?: string; email_sent?: boolean }>("/api/admin/admins", { name: "", email });
      toast(inviteMessage("Administrador cadastrado.", r));
      setEmail("");
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const addRisk = async () => {
    if (!newRisk) return;
    const { id, ...body } = newRisk;
    try {
      if (id) await api("admin").put(`/api/admin/risks/${id}`, body);
      else await api("admin").post("/api/admin/risks", body);
      toast(id ? "Risco atualizado" : "Risco cadastrado");
      setNewRisk(null);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const deleteRisk = async () => {
    if (!removingRisk) return;
    try { await api("admin").del(`/api/admin/risks/${removingRisk.id}`); toast("Risco excluído"); setRemovingRisk(null); state.reload(); }
    catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <Loader state={state}>{(d) => (
      <div className="max-w-[720px] mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 style={fs("display", "bold")}>Configurações</h1>
          <button onClick={save} className={BTN.primary}><Save className="w-4 h-4" strokeWidth={1.5} /> Salvar</button>
        </div>
        <Card className="p-6">
          <h3 className="mb-4">Dados da Plataforma</h3>
          <div className="space-y-4">
            <Field label="Nome da Plataforma"><input value={v.platform_name ?? ""} onChange={(e) => set("platform_name", e.target.value)} className={INPUT} /></Field>
            <Field label="Logo">
              <div className="flex items-center gap-4">
                <div className="w-[120px] h-[120px] bg-surface-hover border-2 border-dashed border-border flex items-center justify-center rounded-[var(--radius-card)]"><Upload className="w-6 h-6 text-text-muted" strokeWidth={1.5} /></div>
                <button onClick={() => toast("Upload de logo disponível em breve")} className={BTN.secondary}>Upload</button>
              </div>
            </Field>
            <Field label="Cor primária">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md border border-border" style={{ background: v.primary_color }} />
                <input value={v.primary_color ?? ""} onChange={(e) => set("primary_color", e.target.value)} className={`${INPUT} !w-32`} />
              </div>
            </Field>
          </div>
        </Card>
        <Card className="p-6">
          <h3 className="mb-4">Configurações de Sessão</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Duração do slot (min)"><input type="number" value={v.slot_minutes ?? ""} onChange={(e) => set("slot_minutes", e.target.value)} className={INPUT} /></Field>
            <Field label="Validade do link">
              <select value={v.link_validity_hours} onChange={(e) => set("link_validity_hours", e.target.value)} className={INPUT}>
                {["12", "24", "48"].map((h) => <option key={h} value={h}>{h} horas</option>)}
              </select>
            </Field>
            <Field label="Validade do download (dias)">
              <select value={v.download_validity_days} onChange={(e) => set("download_validity_days", e.target.value)} className={INPUT}>{["7", "30", "90"].map((x) => <option key={x}>{x}</option>)}</select>
            </Field>
            <Field label="Timeout no-show (min)"><input type="number" value={v.noshow_timeout_min ?? ""} onChange={(e) => set("noshow_timeout_min", e.target.value)} className={INPUT} /></Field>
          </div>
        </Card>
        <Card className="p-6">
          <h3 className="mb-4">Notificações</h3>
          <div className="space-y-3">
            {NOTIFS.map(([k, label]) => (
              <div key={k} className="flex items-center justify-between">
                <span style={fs("sm")}>{label}</span>
                <Toggle checked={v[k] !== "false"} onChange={(c) => set(k, String(c))} />
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-6">
          <h3 className="mb-4">Administradores</h3>
          <table className="w-full mb-4">
            <thead><tr className="bg-table-header-bg">{["Nome", "Email", "Último Acesso"].map((h) => <th key={h} className="text-left px-3 py-2 text-table-header-text uppercase tracking-wider" style={fs("xs", "semibold")}>{h}</th>)}</tr></thead>
            <tbody>{d.admins.map((a) => (
              <tr key={a.e} className="border-b border-border" style={{ height: "var(--table-row-height)" }}>
                <td className="px-3" style={fs("sm", "medium")}>{a.n}</td><td className="px-3 text-text-secondary" style={fs("sm")}>{a.e}</td><td className="px-3 text-text-muted" style={fs("sm")}>{a.a}</td>
              </tr>
            ))}</tbody>
          </table>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.com" className={`flex-1 h-10 px-3 bg-input-background border border-input focus:border-primary focus:outline-none ${R}`} />
            <button onClick={invite} disabled={!email.includes("@")} className={BTN.primary}><Plus className="w-4 h-4" strokeWidth={1.5} /> Convidar</button>
          </div>
        </Card>
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3>Riscos Ocupacionais</h3>
            <button onClick={() => setNewRisk({ name: "", tipo: "Físico", codigo_esocial: "", exames: "" })} className={`${BTN.outline} h-9 px-3`} style={fs("sm")}>
              <Plus className="w-3.5 h-3.5" strokeWidth={1.5} /> Novo Risco
            </button>
          </div>
          <table className="w-full">
            <thead><tr className="bg-table-header-bg">{["Nome", "Tipo", "Código eSocial", "Exames", ""].map((h) => <th key={h} className="text-left px-3 py-2 text-table-header-text uppercase tracking-wider" style={fs("xs", "semibold")}>{h}</th>)}</tr></thead>
            <tbody>{d.risks.map((r) => (
              <tr key={r.id} className="border-b border-border" style={{ height: 44 }}>
                <td className="px-3" style={fs("sm", "medium")}>{r.n}</td><td className="px-3"><Badge variant={r.v}>{r.t}</Badge></td>
                <td className="px-3 text-text-secondary" style={fs("sm")}>{r.c}</td><td className="px-3 text-text-secondary" style={fs("sm")}>{r.ex}</td>
                <td className="px-3 w-10"><RowMenu items={[
                  { icon: Pencil, label: "Editar", action: () => setNewRisk({ id: r.id, name: r.n, tipo: r.t, codigo_esocial: r.c === "—" ? "" : r.c, exames: r.ex === "—" ? "" : r.ex }) },
                  { icon: Trash2, label: "Excluir", danger: true, action: () => setRemovingRisk(r) },
                ]} /></td>
              </tr>
            ))}</tbody>
          </table>
        </Card>
        {newRisk && (
          <Modal title={newRisk.id ? "Editar Risco" : "Novo Risco"} onClose={() => setNewRisk(null)} width={440}
            footer={<><button onClick={() => setNewRisk(null)} className={BTN.ghost}>Cancelar</button><button onClick={addRisk} disabled={newRisk.name.trim().length < 2} className={BTN.primary}>{newRisk.id ? "Salvar" : "Cadastrar"}</button></>}>
            <div className="space-y-4">
              <Field label="Nome *"><input value={newRisk.name} onChange={(e) => setNewRisk({ ...newRisk, name: e.target.value })} className={INPUT} /></Field>
              <Field label="Tipo"><select value={newRisk.tipo} onChange={(e) => setNewRisk({ ...newRisk, tipo: e.target.value })} className={INPUT}>{["Físico", "Químico", "Biológico", "Ergonômico", "Acidente"].map((t) => <option key={t}>{t}</option>)}</select></Field>
              <Field label="Código eSocial"><input value={newRisk.codigo_esocial} onChange={(e) => setNewRisk({ ...newRisk, codigo_esocial: e.target.value })} className={INPUT} placeholder="09.01.001" /></Field>
              <Field label="Exames"><input value={newRisk.exames} onChange={(e) => setNewRisk({ ...newRisk, exames: e.target.value })} className={INPUT} placeholder="Audiometria" /></Field>
            </div>
            {newRisk.id && <p className="text-text-muted mt-3" style={fs("xs")}>A alteração vale para todos os cargos que usam este risco, em todas as empresas.</p>}
          </Modal>
        )}
        {removingRisk && (
          <ConfirmModal title="Excluir risco" icon={<Trash2 className="w-6 h-6" strokeWidth={1.5} />} confirmLabel="Excluir"
            message={<>Excluir o risco <strong className="text-foreground">{removingRisk.n}</strong>?</>}
            warning="Só é possível excluir riscos que nenhum cargo usa. Se algum usar, a empresa precisa desvinculá-lo antes."
            onConfirm={deleteRisk} onClose={() => setRemovingRisk(null)} />
        )}
      </div>
    )}</Loader>
  );
}
