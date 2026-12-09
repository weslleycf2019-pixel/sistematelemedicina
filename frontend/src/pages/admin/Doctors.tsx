import { useState } from "react";
import { Ban, Building2, Calendar, Eye, Pencil, Plus, Video } from "lucide-react";
import {
  Avatar, Badge, BTN, Card, ConfirmModal, Field, fs, INPUT, InfoRows, Loader, Modal, PageHeader, RC, RowMenu,
  SearchInput, Table, Td, Tr,
} from "../../components/ui";
import { useAccountActions } from "../../components/AccountActions";
import { api, inviteMessage } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import { UFS, type Doctor } from "../../lib/types";

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function DoctorForm({ initial, onClose, onSaved }: { initial?: Doctor; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    name: initial?.name ?? "", email: initial?.email ?? "", crm: initial?.crm_numero ?? "", uf: initial?.uf ?? "SP",
    telefone: initial && initial.telefone !== "—" ? initial.telefone : "",
  });
  // Horários: dias marcados + início/fim (vira a disponibilidade semanal do médico, a mesma de "Minha Agenda").
  const agenda = initial?.agenda ?? { days: [0, 1, 2, 3, 4], start: "08:00", end: "17:00", uniform: true };
  const [h, setH] = useState({ days: agenda.days, start: agenda.start, end: agenda.end });
  const [hTouched, setHTouched] = useState(!initial);
  const setHor = (v: Partial<typeof h>) => { setH((x) => ({ ...x, ...v })); setHTouched(true); };
  const toggleDay = (d: number) => setHor({ days: h.days.includes(d) ? h.days.filter((x) => x !== d) : [...h.days, d].sort() });
  const hValid = h.days.length > 0 && h.start < h.end;
  const save = async () => {
    // Na edição, só manda os horários se foram mexidos: não sobrescreve a agenda que o médico montou.
    const body = { ...f, horarios: hTouched ? h : null };
    try {
      const r = initial
        ? await api("admin").put(`/api/admin/doctors/${initial.id}`, body)
        : await api("admin").post<{ temp_password?: string; email_sent?: boolean }>("/api/admin/doctors", body);
      toast(initial ? "Médico salvo" : inviteMessage("Médico cadastrado.", r as { temp_password?: string; email_sent?: boolean }));
      onSaved();
      onClose();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const input = (k: keyof typeof f, p = "") => <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={INPUT} placeholder={p} />;
  return (
    <Modal title={initial ? "Editar Médico" : "Adicionar Médico"} onClose={onClose} width={500}
      footer={<><button onClick={onClose} className={BTN.ghost}>Cancelar</button>
        <button onClick={save} disabled={!f.name || !f.email || !f.crm || (hTouched && !hValid)} className={BTN.primary}>{initial ? "Salvar" : "Cadastrar"}</button></>}>
      <div className="space-y-4">
        <Field label="Nome completo">{input("name", "Dr. Nome")}</Field>
        <Field label="Email">{input("email", "medico@email.com")}</Field>
        <Field label="Telefone">{input("telefone", "(11) 99999-9999")}</Field>
        <Field label="CRM">{input("crm", "123456")}</Field>
        <Field label="UF"><select value={f.uf} onChange={(e) => setF({ ...f, uf: e.target.value })} className={INPUT}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Field>
        <Field label="Horários">
          <div className="flex gap-1.5 flex-wrap mb-3">
            {DAYS.map((d, i) => (
              <button key={d} type="button" onClick={() => toggleDay(i)} style={fs("xs", "medium")}
                className={`h-8 w-12 rounded-full transition-colors ${h.days.includes(i) ? "bg-primary text-primary-foreground" : "bg-card border border-border text-text-secondary hover:bg-surface-hover"}`}>{d}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><span className="block mb-1 text-text-muted" style={fs("xs")}>Início</span><input type="time" value={h.start} onChange={(e) => setHor({ start: e.target.value })} className={INPUT} /></div>
            <div><span className="block mb-1 text-text-muted" style={fs("xs")}>Fim</span><input type="time" value={h.end} onChange={(e) => setHor({ end: e.target.value })} className={INPUT} /></div>
          </div>
          {hTouched && !hValid && <p className="text-destructive mt-1" style={fs("xs")}>Marque pelo menos um dia e um início antes do fim.</p>}
          {initial && !agenda.uniform && (
            <p className="text-warning mt-2" style={fs("xs")}>Hoje: {initial.horarios}, com horários diferentes por dia. Se você alterar aqui, a agenda inteira passa a ser este horário único.</p>
          )}
          {initial && agenda.days.length === 0 && <p className="text-text-muted mt-2" style={fs("xs")}>O médico ainda não tem horários cadastrados.</p>}
        </Field>
      </div>
    </Modal>
  );
}

export function Doctors() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<Doctor | null>(null);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [toggling, setToggling] = useState<Doctor | null>(null);
  const state = useApi<Doctor[]>("admin", "/api/admin/doctors");
  const account = useAccountActions(state.reload);
  const list =(state.data ?? []).filter((d) => d.name.toLowerCase().includes(q.toLowerCase()));

  const toggle = async () => {
    if (!toggling) return;
    await api("admin").patch(`/api/admin/doctors/${toggling.id}/status`, { active: toggling.status !== "Ativo" });
    toast(`Médico ${toggling.status === "Ativo" ? "desativado" : "reativado"}`);
    setToggling(null);
    state.reload();
  };

  return (
    <div>
      <PageHeader title="Médicos" subtitle={`${state.data?.length ?? 0} cadastrados`}>
        <SearchInput value={q} onChange={setQ} placeholder="Buscar médico..." />
        <button onClick={() => setCreating(true)} className={BTN.primary}><Plus className="w-4 h-4" strokeWidth={1.5} /> Novo Médico</button>
      </PageHeader>
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <Table headers={["Médico", "CRM/UF", "Especialidade", "Empresas", "Consultas", "Status", ""]}>
            {list.map((d) => (
              <Tr key={d.id} onClick={() => setViewing(d)}>
                <Td><div className="flex items-center gap-3"><Avatar name={d.name} solid /><span style={fs("sm", "medium")}>{d.name}</span></div></Td>
                <Td muted>{d.crm}</Td><Td>{d.esp}</Td><Td>{d.empresas}</Td><Td>{d.consultas}</Td>
                <Td><Badge variant={d.status === "Ativo" ? "success" : "gray"} dot>{d.status}</Badge></Td>
                <Td><RowMenu items={[
                  { icon: Eye, label: "Ver perfil", action: () => setViewing(d) },
                  { icon: Pencil, label: "Editar médico", action: () => setEditing(d) },
                  ...account.items({ id: d.user_id, name: d.name, email: d.email }),
                  { icon: Ban, label: d.status === "Ativo" ? "Desativar" : "Reativar", action: () => setToggling(d), danger: d.status === "Ativo" },
                ]} /></Td>
              </Tr>
            ))}
          </Table>
        </Card>
      )}</Loader>

      {account.modals}
      {creating && <DoctorForm onClose={() => setCreating(false)} onSaved={state.reload} />}
      {editing && <DoctorForm initial={editing} onClose={() => setEditing(null)} onSaved={state.reload} />}
      {viewing && (
        <Modal title="Perfil do Médico" onClose={() => setViewing(null)} width={560}
          footer={<><button onClick={() => setViewing(null)} className={BTN.ghost}>Fechar</button>
            <button onClick={() => { setEditing(viewing); setViewing(null); }} className={BTN.outline}>Editar</button></>}>
          <div className="flex items-center gap-4 mb-6">
            <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
              <span style={{ ...fs("h2", "semibold"), color: "var(--primary-foreground)" }}>{viewing.name.replace(/^Dra?\.\s*/, "").split(" ").slice(0, 2).map((p) => p[0]).join("")}</span>
            </div>
            <div>
              <h3>{viewing.name}</h3>
              <p className="text-text-secondary" style={fs("sm")}>{viewing.crm}</p>
              <div className="mt-1"><Badge variant={viewing.status === "Ativo" ? "success" : "gray"} dot>{viewing.status}</Badge></div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4 mb-6">
            {[{ icon: Building2, l: "Empresas", v: viewing.empresas }, { icon: Video, l: "Consultas", v: viewing.consultas }, { icon: Calendar, l: "Desde", v: viewing.desde }].map((s) => (
              <div key={s.l} className={`bg-surface-hover p-3 text-center ${RC}`}>
                <s.icon className="w-4 h-4 text-text-muted mx-auto mb-1" strokeWidth={1.5} />
                <p style={fs("h3", "bold")}>{s.v}</p>
                <p className="text-text-muted" style={fs("xs")}>{s.l}</p>
              </div>
            ))}
          </div>
          <div className="space-y-4">
            <Card className="p-4">
              <h4 className="mb-2" style={fs("sm", "semibold")}>Informações de Contato</h4>
              <InfoRows rows={[{ l: "Email", v: viewing.email }, { l: "Telefone", v: viewing.telefone }, { l: "Especialidade", v: viewing.esp }, { l: "Horários", v: viewing.horarios }]} />
            </Card>
            <Card className="p-4">
              <h4 className="mb-2" style={fs("sm", "semibold")}>Empresas Vinculadas</h4>
              <div className="flex flex-wrap gap-1.5">{viewing.empresaList.length ? viewing.empresaList.map((e) => <Badge key={e} variant="primary">{e}</Badge>) : <span className="text-text-muted" style={fs("sm")}>Nenhuma</span>}</div>
            </Card>
          </div>
        </Modal>
      )}
      {toggling && (
        <ConfirmModal title={`${toggling.status === "Ativo" ? "Desativar" : "Reativar"} Médico`} icon={<Ban className="w-6 h-6" strokeWidth={1.5} />}
          message={<>Tem certeza que deseja {toggling.status === "Ativo" ? "desativar" : "reativar"} o médico <strong className="text-foreground">{toggling.name}</strong>?</>}
          warning={toggling.status === "Ativo" ? "O médico não poderá realizar consultas enquanto estiver desativado. Consultas agendadas serão mantidas." : undefined}
          onConfirm={toggle} onClose={() => setToggling(null)} />
      )}
    </div>
  );
}
