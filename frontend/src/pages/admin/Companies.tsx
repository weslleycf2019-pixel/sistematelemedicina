import { useRef, useState } from "react";
import { Ban, Building2, Check, Eye, Pencil, Plus, Search, ShieldCheck, Stethoscope, UserCheck, UserCog, UserX, X } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Avatar, Badge, BTN, Breadcrumb, Card, ConfirmModal, EMP_STATUS_VARIANT, ErrorBox, Field, fs, INPUT, InfoRows,
  Loader, Modal, PageHeader, R, RISK_VARIANT, RowMenu, Spinner, Table, TableFooter, Td, Tr,
} from "../../components/ui";
import { useAccountActions } from "../../components/AccountActions";
import { api, inviteMessage } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import { type Company, type Employee } from "../../lib/types";
import { CompanyDialog, CompanyMenu } from "./CompanyControls";
import { CompanyForm, companyErrorMessage } from "./CompanyForm";

const companyName = (company: Company) => company.fantasia || company.razao;
const companyPath = (company: Company) => `/admin/companies/${company.id}`;
const searchKey = (value: string) => value.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");

function CompanyStatus({ company }: { company: Company }) {
  return <Badge variant={company.status === "Ativa" ? "success" : "gray"} dot>{company.status}</Badge>;
}

function CompanyIdentity({ company }: { company: Company }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-subtle">
        <Building2 className="h-4 w-4 text-primary" strokeWidth={1.5} />
      </div>
      <div className="min-w-0 break-words">
        <Link to={companyPath(company)} onClick={(event) => event.stopPropagation()} className="font-medium text-foreground hover:underline">
          {companyName(company)}
        </Link>
        <p className="text-xs text-text-secondary">{company.razao}</p>
      </div>
    </div>
  );
}

function CompanyStatusDialog({ company, onClose, onSaved }: {
  company: Company;
  onClose: () => void;
  onSaved: (saved: Company) => void;
}) {
  const toast = useToast();
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = company.status !== "Ativa";
  const action = active ? "Reativar empresa" : "Desativar empresa";

  async function confirm() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = await api("admin").patch<Company>(`/api/admin/companies/${company.id}/status`, { active });
      if (saved?.id !== company.id) throw new Error("Resposta de status inválida");
      onSaved(saved);
      onClose();
      toast(active ? "Empresa reativada" : "Empresa desativada");
    } catch (failure) {
      setError(companyErrorMessage(failure, "Não foi possível alterar o status da empresa. Tente novamente."));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <CompanyDialog
      title={action}
      onClose={onClose}
      busy={busy}
      footer={<>
        <button type="button" data-initial-focus onClick={onClose} disabled={busy} className={BTN.ghost}>Cancelar</button>
        <button type="button" onClick={confirm} disabled={busy} className={active ? BTN.primary : BTN.danger}>
          {busy ? "Atualizando status…" : action}
        </button>
      </>}
    >
      <p className="text-sm text-text-secondary">
        O status de <strong className="text-foreground">{companyName(company)}</strong> será alterado para {active ? "Ativa" : "Inativa"}.
      </p>
      {error && <p role="alert" className="mt-3 rounded border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    </CompanyDialog>
  );
}

export function Companies() {
  const navigate = useNavigate();
  const searchInput = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [toggling, setToggling] = useState<Company | null>(null);
  const state = useApi<Company[]>("admin", "/api/admin/companies");
  const query = searchKey(q);
  const list = (state.data ?? []).filter((company) =>
    [company.fantasia, company.razao, company.cnpj].some((value) => searchKey(value).includes(query)));

  function clearSearch() {
    setQ("");
    searchInput.current?.focus();
  }

  function saveCompany(saved: Company) {
    const company: Company = {
      id: saved.id,
      name: saved.name,
      razao: saved.razao,
      fantasia: saved.fantasia,
      cnpj: saved.cnpj,
      cnae: saved.cnae,
      risco: saved.risco,
      endereco: saved.endereco,
      cidade: saved.cidade,
      estado: saved.estado,
      telefone: saved.telefone,
      email: saved.email,
      status: saved.status,
      funcionarios: saved.funcionarios,
      medicos: saved.medicos,
      desde: saved.desde,
    };
    state.setData((previous) => [...(previous ?? []).filter((current) => current.id !== company.id), company]
      .sort((left, right) => companyName(left).localeCompare(companyName(right), "pt-BR")));
  }

  function menu(company: Company) {
    const active = company.status === "Ativa";
    return (
      <CompanyMenu label={`Ações de ${companyName(company)}`} items={[
        { icon: Eye, label: "Ver detalhes", action: () => navigate(companyPath(company)) },
        { icon: Pencil, label: "Editar empresa", action: () => setEditing(company) },
        { icon: Ban, label: active ? "Desativar empresa" : "Reativar empresa", action: () => setToggling(company), danger: active },
      ]} />
    );
  }

  return (
    <div>
      <PageHeader title="Empresas" subtitle={state.data ? `${state.data.length} cadastradas` : undefined}>
        <div className="relative w-full sm:w-64">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input ref={searchInput} aria-label="Buscar empresas" value={q} onChange={(event) => setQ(event.target.value)}
            placeholder="Buscar empresa..." className={`${INPUT} pl-9 pr-10`} />
          {q && <button type="button" aria-label="Limpar busca" onClick={clearSearch}
            className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-2 text-text-secondary hover:bg-surface-hover"><X className="h-4 w-4" /></button>}
        </div>
        <button type="button" onClick={() => setCreating(true)} className={BTN.primary} disabled={state.data === null}>
          <Plus className="h-4 w-4" strokeWidth={1.5} /> Nova Empresa
        </button>
      </PageHeader>
      {state.data === null ? (
        state.error
          ? <ErrorBox message="Não foi possível carregar as empresas." onRetry={state.reload} />
          : <div role="status" aria-label="Carregando empresas"><Spinner full /></div>
      ) : list.length === 0 ? (
        <Card className="p-8 text-center">
          <h2 className="font-semibold">{state.data.length ? "Nenhuma empresa encontrada" : "Nenhuma empresa cadastrada"}</h2>
          <p className="mt-2 text-sm text-text-secondary">
            {state.data.length ? "Tente outro nome, razão social ou CNPJ." : "Use Nova Empresa para fazer o primeiro cadastro."}
          </p>
          {state.data.length > 0 && <button type="button" onClick={clearSearch} className={`${BTN.outline} mt-4`}>Limpar pesquisa</button>}
        </Card>
      ) : (
        <>
          <Card className="hidden overflow-hidden md:block">
            <Table headers={["Empresa", "CNPJ", "Grau de Risco", "Funcionários", "Médicos", "Status", ""]}>
              {list.map((company) => (
                <Tr key={company.id} onClick={() => navigate(companyPath(company))}>
                  <Td><CompanyIdentity company={company} /></Td>
                  <Td muted>{company.cnpj}</Td>
                  <Td><Badge variant={RISK_VARIANT[company.risco]}>{company.risco}</Badge></Td>
                  <Td>{company.funcionarios}</Td>
                  <Td>{company.medicos}</Td>
                  <Td><CompanyStatus company={company} /></Td>
                  <Td>{menu(company)}</Td>
                </Tr>
              ))}
            </Table>
            <TableFooter shown={list.length} total={state.data.length} />
          </Card>
          <ul aria-label="Empresas cadastradas" className="space-y-3 md:hidden">
            {list.map((company) => (
              <li key={company.id}>
                <Card className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <CompanyIdentity company={company} />
                    {menu(company)}
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
                    <div><dt className="text-text-secondary">CNPJ</dt><dd className="break-words">{company.cnpj}</dd></div>
                    <div><dt className="text-text-secondary">Status</dt><dd><CompanyStatus company={company} /></dd></div>
                    <div><dt className="text-text-secondary">Grau de risco</dt><dd><Badge variant={RISK_VARIANT[company.risco]}>{company.risco}</Badge></dd></div>
                    <div><dt className="text-text-secondary">Funcionários</dt><dd>{company.funcionarios}</dd></div>
                    <div><dt className="text-text-secondary">Médicos</dt><dd>{company.medicos}</dd></div>
                  </dl>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
      {creating && <CompanyForm onClose={() => setCreating(false)} onSaved={saveCompany} />}
      {editing && <CompanyForm initial={editing} onClose={() => setEditing(null)} onSaved={saveCompany} />}
      {toggling && <CompanyStatusDialog company={toggling} onClose={() => setToggling(null)} onSaved={saveCompany} />}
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
