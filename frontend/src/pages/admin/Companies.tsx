import { useState } from "react";
import { Ban, Building2, Check, Eye, Info, Pencil, Plus, ShieldCheck, Stethoscope, UserCheck, UserCog, UserX } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Avatar, Badge, BTN, Breadcrumb, Card, ConfirmModal, EMP_STATUS_VARIANT, Field, fs, INPUT, InfoRows, Loader, Modal,
  PageHeader, R, RISK_VARIANT, RowMenu, SearchInput, Table, TableFooter, Td, Tr,
} from "../../components/ui";
import { useAccountActions } from "../../components/AccountActions";
import { api, inviteMessage } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import { UFS, type Company, type Employee } from "../../lib/types";

const EMPTY = { razao: "", fantasia: "", cnpj: "", cnae: "", risco: 1, endereco: "", cidade: "", estado: "SP", telefone: "", email: "", gestor_nome: "", gestor_email: "" };
type Form = typeof EMPTY;

/** Modal de cadastro/edição de empresa. */
function CompanyForm({ initial, onClose, onSaved }: { initial?: Company; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Form>(initial ? { ...EMPTY, ...initial, cnae: initial.cnae === "—" ? "" : initial.cnae,
    endereco: initial.endereco === "—" ? "" : initial.endereco, telefone: initial.telefone === "—" ? "" : initial.telefone,
    email: initial.email === "—" ? "" : initial.email } : EMPTY);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Form, v: string | number) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true);
    try {
      const r = initial
        ? await api("admin").put(`/api/admin/companies/${initial.id}`, f)
        : await api("admin").post<{ temp_password?: string; email_sent?: boolean }>("/api/admin/companies", f);
      toast(initial ? "Empresa salva com sucesso" : inviteMessage("Empresa cadastrada.", r as { temp_password?: string; email_sent?: boolean }));
      onSaved();
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const input = (k: keyof Form, placeholder = "") => <input value={f[k] as string} onChange={(e) => set(k, e.target.value)} className={INPUT} placeholder={placeholder} />;
  return (
    <Modal title={initial ? "Editar Empresa" : "Cadastrar Empresa"} onClose={onClose} width={600}
      footer={<><button onClick={onClose} className={BTN.ghost}>Cancelar</button>
        <button onClick={save} disabled={busy || !f.razao || !f.cnpj} className={BTN.primary}>{initial ? "Salvar Alterações" : "Cadastrar"}</button></>}>
      <div className="space-y-4">
        <Field label="Razão Social *">{input("razao", "Empresa Ltda")}</Field>
        <Field label="Nome Fantasia">{input("fantasia", "Nome Fantasia")}</Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="CNPJ *">{input("cnpj", "XX.XXX.XXX/XXXX-XX")}</Field>
          <Field label="CNAE">{input("cnae", "CNAE")}</Field>
        </div>
        <Field label="Grau de Risco">
          <select value={f.risco} onChange={(e) => set("risco", Number(e.target.value))} className={INPUT}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </Field>
        <Field label="Endereço">{input("endereco")}</Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Cidade">{input("cidade")}</Field>
          <Field label="Estado"><select value={f.estado} onChange={(e) => set("estado", e.target.value)} className={INPUT}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Telefone">{input("telefone")}</Field>
          <Field label="Email">{input("email")}</Field>
        </div>
        {!initial && (
          <div className="border-t border-border pt-4 mt-4">
            <h3 className="mb-3">Primeiro Usuário (Gestor de RH)</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Nome">{input("gestor_nome")}</Field>
              <Field label="Email">{input("gestor_email")}</Field>
            </div>
            <div className={`mt-3 p-3 bg-info/10 border border-info/20 flex items-start gap-2 ${R}`}>
              <Info className="w-4 h-4 text-info flex-shrink-0 mt-0.5" strokeWidth={1.5} />
              <p className="text-info" style={fs("sm")}>O gestor receberá um email com instruções para acessar o portal da empresa.</p>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function Companies() {
  const navigate = useNavigate();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [toggling, setToggling] = useState<Company | null>(null);
  const state = useApi<Company[]>("admin", "/api/admin/companies");
  const list = (state.data ?? []).filter((c) => `${c.name} ${c.fantasia} ${c.cnpj}`.toLowerCase().includes(q.toLowerCase()));

  const toggle = async () => {
    if (!toggling) return;
    await api("admin").patch(`/api/admin/companies/${toggling.id}/status`, { active: toggling.status !== "Ativa" });
    toast(`Empresa ${toggling.status === "Ativa" ? "desativada" : "reativada"}`);
    setToggling(null);
    state.reload();
  };

  return (
    <div>
      <PageHeader title="Empresas" subtitle={`${state.data?.length ?? 0} cadastradas`}>
        <SearchInput value={q} onChange={setQ} placeholder="Buscar empresa..." />
        <button onClick={() => setCreating(true)} className={BTN.primary}><Plus className="w-4 h-4" strokeWidth={1.5} /> Nova Empresa</button>
      </PageHeader>
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <Table headers={["Empresa", "CNPJ", "Grau de Risco", "Funcionários", "Médicos", "Status", ""]}>
            {list.map((c) => (
              <Tr key={c.id} onClick={() => navigate(`/admin/companies/${c.id}`)}>
                <Td>
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-primary-subtle flex items-center justify-center flex-shrink-0"><Building2 className="w-4 h-4 text-primary" strokeWidth={1.5} /></div>
                    <div><p style={fs("sm", "medium")}>{c.fantasia}</p><p className="text-text-muted" style={fs("xs")}>{c.name}</p></div>
                  </div>
                </Td>
                <Td muted>{c.cnpj}</Td>
                <Td><Badge variant={RISK_VARIANT[c.risco]}>{c.risco}</Badge></Td>
                <Td>{c.funcionarios}</Td>
                <Td>{c.medicos}</Td>
                <Td><Badge variant={c.status === "Ativa" ? "success" : "gray"} dot>{c.status}</Badge></Td>
                <Td><RowMenu items={[
                  { icon: Eye, label: "Ver detalhes", action: () => navigate(`/admin/companies/${c.id}`) },
                  { icon: Pencil, label: "Editar empresa", action: () => setEditing(c) },
                  { icon: Ban, label: c.status === "Ativa" ? "Desativar" : "Reativar", action: () => setToggling(c), danger: c.status === "Ativa" },
                ]} /></Td>
              </Tr>
            ))}
          </Table>
          <TableFooter shown={list.length} total={state.data?.length ?? 0} />
        </Card>
      )}</Loader>
      {creating && <CompanyForm onClose={() => setCreating(false)} onSaved={state.reload} />}
      {editing && <CompanyForm initial={editing} onClose={() => setEditing(null)} onSaved={state.reload} />}
      {toggling && (
        <ConfirmModal title="Confirmar Ação" icon={<Ban className="w-6 h-6" strokeWidth={1.5} />} danger={toggling.status === "Ativa"}
          message={<>Você tem certeza de que deseja {toggling.status === "Ativa" ? "desativar" : "reativar"} a empresa <strong className="text-foreground">{toggling.fantasia}</strong>?</>}
          warning={toggling.status === "Ativa" ? "Os usuários da empresa perderão o acesso ao portal enquanto ela estiver desativada." : undefined}
          onConfirm={toggle} onClose={() => setToggling(null)} />
      )}
    </div>
  );
}

// ======================================================================== Detalhe
type Detail = {
  company: Company;
  stats: { funcionarios: number; consultas: number; asos: number; vencidos: number };
  alerts: { vencidos: number; asos_pendentes: number; agendadas_semana: number };
  employees: Employee[];
  doctors: { id: number; name: string; crm: string; esp: string; coord: boolean; desde: string }[];
  users: PortalUser[];
};
type PortalUser = { id: number; name: string; email: string; role: string; acesso: string; active: boolean };
const TABS = ["Visão Geral", "Funcionários", "Médicos Vinculados", "Usuários do Portal"];

export function CompanyDetail() {
  const { id } = useParams();
  const toast = useToast();
  const [tab, setTab] = useState(0);
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [inviting, setInviting] = useState(false);
  const state = useApi<Detail>("admin", `/api/admin/companies/${id}`);
  const account = useAccountActions(state.reload);
  const doctorOptions = useApi<{ id: number; name: string; crm: string }[]>("admin", linking ? "/api/admin/doctors-options" : null);
  const [link, setLink] = useState({ doctor_id: 0, coordenador: false });
  const [invite, setInvite] = useState({ name: "", email: "", company_role: "Operador" });
  const [roleEdit, setRoleEdit] = useState<{ user: PortalUser; role: string } | null>(null);
  const [access, setAccess] = useState<PortalUser | null>(null);
  const [busy, setBusy] = useState(false);

  const saveRole = async () => {
    if (!roleEdit) return;
    setBusy(true);
    try {
      await api("admin").put(`/api/admin/users/${roleEdit.user.id}/company-role`, { company_role: roleEdit.role });
      toast("Perfil alterado");
      setRoleEdit(null);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  const toggleAccess = async () => {
    if (!access) return;
    setBusy(true);
    try {
      await api("admin").patch(`/api/admin/users/${access.id}/status`, { active: !access.active });
      toast(access.active ? "Acesso removido" : "Acesso devolvido");
      setAccess(null);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  const doLink = async () => {
    try {
      await api("admin").post(`/api/admin/companies/${id}/doctors`, link);
      toast("Médico vinculado");
      setLinking(false);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const doInvite = async () => {
    try {
      const r = await api("admin").post<{ temp_password?: string; email_sent?: boolean }>(`/api/admin/companies/${id}/users`, invite);
      toast(inviteMessage("Usuário cadastrado.", r));
      setInviting(false);
      state.reload();
    } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <Loader state={state}>{(d) => {
      const c = d.company;
      return (
        <div>
          <Breadcrumb items={[{ label: "Empresas", to: "/admin/companies" }, { label: c.razao }]} />
          <Card className="p-6 mb-6">
            <div className="flex flex-col md:flex-row items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-16 h-16 rounded-lg bg-primary-subtle flex items-center justify-center flex-shrink-0"><Building2 className="w-8 h-8 text-primary" strokeWidth={1.5} /></div>
                <div>
                  <h1>{c.razao}</h1>
                  <p className="text-text-secondary" style={fs("sm")}>{c.fantasia} · CNPJ: {c.cnpj} · CNAE: {c.cnae}</p>
                  <div className="mt-2"><Badge variant={RISK_VARIANT[c.risco]}>Grau de Risco: {c.risco}</Badge></div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant={c.status === "Ativa" ? "success" : "gray"} dot>{c.status}</Badge>
                <span className="text-text-muted" style={fs("xs")}>Desde {c.desde}</span>
                <button onClick={() => setEditing(true)} className={BTN.outline}>Editar</button>
              </div>
            </div>
          </Card>
          <div className="flex border-b border-border mb-6 overflow-x-auto">
            {TABS.map((t, i) => (
              <button key={t} onClick={() => setTab(i)} style={fs("sm", "medium")}
                className={`h-12 px-5 border-b-2 whitespace-nowrap transition-colors ${tab === i ? "text-primary border-primary" : "text-text-secondary border-transparent hover:text-foreground"}`}>{t}</button>
            ))}
          </div>

          {tab === 0 && (
            <div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                {[{ l: "Funcionários", v: d.stats.funcionarios }, { l: "Consultas realizadas", v: d.stats.consultas },
                  { l: "ASOs emitidos", v: d.stats.asos }, { l: "Periódicos vencidos", v: d.stats.vencidos, danger: true }].map((s) => (
                  <Card key={s.l} className="p-4">
                    <p className="text-text-secondary" style={fs("sm")}>{s.l}</p>
                    <p className={s.danger ? "text-destructive" : "text-foreground"} style={fs("h1", "bold")}>{s.v}</p>
                  </Card>
                ))}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="p-5">
                  <h3 className="mb-3">Dados da Empresa</h3>
                  <InfoRows rows={[{ l: "Razão Social", v: c.razao }, { l: "Nome Fantasia", v: c.fantasia }, { l: "CNPJ", v: c.cnpj },
                    { l: "CNAE", v: c.cnae }, { l: "Grau de Risco", v: String(c.risco) }, { l: "Endereço", v: c.endereco },
                    { l: "Cidade/UF", v: `${c.cidade}/${c.estado}` }, { l: "Telefone", v: c.telefone }, { l: "Email", v: c.email }]} />
                </Card>
                <Card className="p-5">
                  <h3 className="mb-3">Alertas</h3>
                  <div className="space-y-2" style={fs("sm")}>
                    <div className={`p-3 bg-destructive/5 border border-destructive/20 text-destructive ${R}`}>{d.alerts.vencidos} funcionários com periódico vencido</div>
                    <div className={`p-3 bg-warning/10 border border-warning/20 text-warning ${R}`}>{d.alerts.asos_pendentes} ASOs pendentes de emissão</div>
                    <div className={`p-3 bg-info/10 border border-info/20 text-info ${R}`}>{d.alerts.agendadas_semana} consultas agendadas esta semana</div>
                  </div>
                </Card>
              </div>
            </div>
          )}

          {tab === 1 && (
            <Card className="overflow-hidden">
              <div className="px-5 py-3 border-b border-border"><h3>Funcionários</h3></div>
              <Table headers={["Nome", "CPF", "Cargo", "Departamento", "Status", "Último Exame", "Próximo Periódico"]}>
                {d.employees.map((e) => (
                  <Tr key={e.id}>
                    <Td strong>{e.name}</Td><Td muted>{e.cpf}</Td><Td>{e.cargo}</Td><Td muted>{e.dept}</Td>
                    <Td><Badge variant={EMP_STATUS_VARIANT[e.status]}>{e.status}</Badge></Td>
                    <Td muted>{e.ultimo}</Td>
                    <Td><div className="flex items-center gap-2"><span>{e.proximo}</span><Badge variant={e.periodico_variant}>{e.periodico}</Badge></div></Td>
                  </Tr>
                ))}
              </Table>
            </Card>
          )}

          {tab === 2 && (
            <div>
              <div className="flex justify-end mb-4">
                <button onClick={() => setLinking(true)} className={BTN.outline}><Stethoscope className="w-4 h-4" strokeWidth={1.5} /> Vincular Médico</button>
              </div>
              <Card className="p-5">
                <h4 className="mb-3">Médicos Vinculados</h4>
                <Table headers={["Médico", "CRM", "Especialidade", "Coordenador PCMSO", "Desde"]}>
                  {d.doctors.map((m) => (
                    <Tr key={m.id}>
                      <Td><div className="flex items-center gap-3"><Avatar name={m.name} solid /><span style={fs("sm", "medium")}>{m.name}</span></div></Td>
                      <Td muted>{m.crm}</Td><Td>{m.esp}</Td>
                      <Td>{m.coord ? <div className="flex items-center gap-1.5"><Check className="w-4 h-4 text-primary" /><Badge variant="primary">Coordenador PCMSO</Badge></div> : <span className="text-text-muted">—</span>}</Td>
                      <Td muted>{m.desde}</Td>
                    </Tr>
                  ))}
                </Table>
              </Card>
            </div>
          )}

          {tab === 3 && (
            <div>
              <div className="flex justify-end mb-4">
                <button onClick={() => setInviting(true)} className={BTN.outline}><UserCog className="w-4 h-4" strokeWidth={1.5} /> Convidar Usuário</button>
              </div>
              <Card className="p-5">
                <h4 className="mb-3">Usuários do Portal</h4>
                <Table headers={["Nome", "Email", "Perfil", "Status", "Último Acesso", ""]}>
                  {d.users.map((u) => (
                    <Tr key={u.id} className={u.active ? "" : "opacity-60"}>
                      <Td strong>{u.name}</Td><Td muted>{u.email}</Td>
                      <Td><Badge variant={u.role === "Admin" ? "primary" : u.role === "Operador" ? "info" : "gray"}>{u.role}</Badge></Td>
                      <Td><Badge variant={u.active ? "success" : "gray"} dot>{u.active ? "Ativo" : "Sem acesso"}</Badge></Td>
                      <Td className="text-text-muted">{u.acesso}</Td>
                      <Td><RowMenu items={[
                        { icon: ShieldCheck, label: "Alterar perfil", action: () => setRoleEdit({ user: u, role: u.role }) },
                        ...(u.active ? account.items(u) : []),
                        u.active
                          ? { icon: UserX, label: "Remover acesso", danger: true, action: () => setAccess(u) }
                          : { icon: UserCheck, label: "Devolver acesso", action: () => setAccess(u) },
                      ]} /></Td>
                    </Tr>
                  ))}
                </Table>
                {account.modals}
                {roleEdit && (
                  <Modal title="Alterar perfil" subtitle={`${roleEdit.user.name} · ${roleEdit.user.email}`} onClose={() => setRoleEdit(null)} width={440}
                    footer={<><button onClick={() => setRoleEdit(null)} className={BTN.ghost}>Cancelar</button>
                      <button onClick={saveRole} disabled={busy || roleEdit.role === roleEdit.user.role} className={BTN.primary}>Salvar</button></>}>
                    <Field label="Perfil">
                      <select value={roleEdit.role} onChange={(e) => setRoleEdit({ ...roleEdit, role: e.target.value })} className={INPUT}>
                        <option>Admin</option><option>Operador</option><option>Visualizador</option>
                      </select>
                    </Field>
                    <p className="text-text-muted mt-2" style={fs("xs")}>A empresa precisa ter sempre pelo menos um Admin ativo.</p>
                  </Modal>
                )}
                {access && (
                  <ConfirmModal title={access.active ? "Remover acesso" : "Devolver acesso"} busy={busy} danger={access.active}
                    icon={access.active ? <UserX className="w-6 h-6" strokeWidth={1.5} /> : <UserCheck className="w-6 h-6" strokeWidth={1.5} />}
                    confirmLabel={access.active ? "Remover acesso" : "Devolver acesso"}
                    message={access.active
                      ? <><strong className="text-foreground">{access.name}</strong> não vai mais conseguir entrar no Portal da Empresa. O histórico dessa pessoa fica guardado.</>
                      : <><strong className="text-foreground">{access.name}</strong> volta a entrar com a mesma senha de antes.</>}
                    warning={access.active ? "Se a pessoa estiver com o portal aberto, a sessão é encerrada na próxima ação." : undefined}
                    onConfirm={toggleAccess} onClose={() => setAccess(null)} />
                )}
              </Card>
            </div>
          )}

          {editing && <CompanyForm initial={c} onClose={() => setEditing(false)} onSaved={state.reload} />}
          {linking && (
            <Modal title="Vincular Médico" onClose={() => setLinking(false)} width={460}
              footer={<><button onClick={() => setLinking(false)} className={BTN.ghost}>Cancelar</button>
                <button onClick={doLink} disabled={!link.doctor_id} className={BTN.primary}>Vincular</button></>}>
              <div className="space-y-4">
                <Field label="Médico">
                  <select value={link.doctor_id} onChange={(e) => setLink({ ...link, doctor_id: Number(e.target.value) })} className={INPUT}>
                    <option value={0}>Selecionar</option>
                    {doctorOptions.data?.filter((o) => !d.doctors.some((x) => x.id === o.id)).map((o) => <option key={o.id} value={o.id}>{o.name} · {o.crm}</option>)}
                  </select>
                </Field>
                <label className="flex items-center gap-2 cursor-pointer" style={fs("sm", "normal")}>
                  <input type="checkbox" checked={link.coordenador} onChange={(e) => setLink({ ...link, coordenador: e.target.checked })} className="w-4 h-4 accent-primary" />
                  Coordenador do PCMSO
                </label>
              </div>
            </Modal>
          )}
          {inviting && (
            <Modal title="Convidar Usuário" onClose={() => setInviting(false)} width={460}
              footer={<><button onClick={() => setInviting(false)} className={BTN.ghost}>Cancelar</button>
                <button onClick={doInvite} disabled={!invite.email || !invite.name} className={BTN.primary}>Convidar</button></>}>
              <div className="space-y-4">
                <Field label="Nome"><input value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} className={INPUT} /></Field>
                <Field label="Email"><input value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} className={INPUT} /></Field>
                <Field label="Role">
                  <select value={invite.company_role} onChange={(e) => setInvite({ ...invite, company_role: e.target.value })} className={INPUT}>
                    <option>Admin</option><option>Operador</option><option>Visualizador</option>
                  </select>
                </Field>
              </div>
            </Modal>
          )}
        </div>
      );
    }}</Loader>
  );
}
