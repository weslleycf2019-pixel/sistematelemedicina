import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AtSign, Building2, KeyRound, ShieldCheck, Stethoscope, UserCheck, UserCog, UserX } from "lucide-react";
import { useParams } from "react-router-dom";
import {
  Avatar, Badge, Breadcrumb, BTN, Card, EMP_STATUS_VARIANT, ErrorBox, InfoRows, R, RISK_VARIANT,
  Spinner, Table, Td, Tr,
} from "../../components/ui";
import { useApi } from "../../lib/hooks";
import type { Company, Employee } from "../../lib/types";
import { CompanyMenu } from "./CompanyControls";
import { CompanyForm } from "./CompanyForm";
import { CompanyUserDialog, LinkCompanyDoctor, type LinkedDoctor, type PortalUser, type UserAction } from "./CompanyDetailActions";

type DetailEmployee = Pick<Employee, "id" | "name" | "cpf" | "cargo" | "dept" | "status" | "ultimo" | "proximo" | "periodico_variant" | "periodico">;
type Detail = {
  company: Company;
  stats: { funcionarios: number; consultas: number; asos: number; vencidos: number };
  alerts: { vencidos: number; asos_pendentes: number; agendadas_semana: number };
  employees: DetailEmployee[];
  doctors: LinkedDoctor[];
  users: PortalUser[];
};
const TABS = ["Visão Geral", "Funcionários", "Médicos Vinculados", "Usuários do Portal"];

function Overview({ detail }: { detail: Detail }) {
  const { company, stats, alerts } = detail;
  return (
    <>
      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[
          { label: "Funcionários não desligados", value: stats.funcionarios },
          { label: "Consultas realizadas", value: stats.consultas },
          { label: "ASOs emitidos", value: stats.asos },
          { label: "Periódicos vencidos", value: stats.vencidos, overdue: true },
        ].map(({ label, value, overdue }) => (
          <div key={label} className={`border border-border bg-card p-4 ${R}`}>
            <dt className="text-sm text-text-secondary">{label}</dt>
            <dd className={`mt-1 text-2xl font-bold ${overdue ? "text-destructive" : "text-foreground"}`}>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <Card className="break-words p-4 sm:p-5">
          <h2 className="mb-3 text-base font-semibold">Dados da Empresa</h2>
          <InfoRows rows={[
            { l: "Razão Social", v: company.razao }, { l: "Nome Fantasia", v: company.fantasia }, { l: "CNPJ", v: company.cnpj },
            { l: "CNAE", v: company.cnae }, { l: "Grau de Risco", v: company.risco }, { l: "Endereço", v: company.endereco },
            { l: "Cidade/UF", v: [company.cidade, company.estado].filter(Boolean).join("/") || "—" },
            { l: "Telefone", v: company.telefone }, { l: "E-mail", v: company.email },
          ]} />
        </Card>
        <Card className="p-4 sm:p-5">
          <h2 className="mb-3 text-base font-semibold">Alertas</h2>
          <ul className="space-y-2 text-sm">
            <li className={`border border-destructive/20 bg-destructive/5 p-3 text-destructive ${R}`}>{alerts.vencidos} funcionários com periódico vencido</li>
            <li className={`border border-warning/20 bg-warning/10 p-3 text-warning ${R}`}>{alerts.asos_pendentes} ASOs pendentes de emissão</li>
            <li className={`border border-info/20 bg-info/10 p-3 text-info ${R}`}>{alerts.agendadas_semana} consultas agendadas nos próximos 7 dias</li>
          </ul>
        </Card>
      </div>
    </>
  );
}

type DetailRow = { id: number; values: ReactNode[]; menu?: ReactNode; muted?: boolean };

function DetailList({ title, columns, rows, empty }: {
  title: string;
  columns: string[];
  rows: DetailRow[];
  empty: string;
}) {
  if (!rows.length) return <Card className="p-6 text-center text-sm text-text-secondary">{empty}</Card>;
  const withActions = rows.some((row) => row.menu);
  return (
    <>
      <Card className="hidden overflow-hidden lg:block">
        <Table headers={withActions ? [...columns, "Ações"] : columns}>
          {rows.map(({ id, values, menu, muted }) => (
            <Tr key={id} className={muted ? "opacity-60" : undefined}>
              {values.map((value, index) => <Td key={columns[index]} strong={index === 0}>{value}</Td>)}
              {menu && <Td>{menu}</Td>}
            </Tr>
          ))}
        </Table>
      </Card>
      <ul aria-label={title} className="space-y-3 lg:hidden">
        {rows.map(({ id, values, menu }) => (
          <li key={id}>
            <Card className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 break-words font-medium">{values[0]}</div>
                {menu}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
                {columns.slice(1).map((column, index) => (
                  <div key={column} className="min-w-0">
                    <dt className="text-text-secondary">{column}</dt>
                    <dd className="break-words">{values[index + 1]}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}

function Employees({ detail }: { detail: Detail }) {
  return (
    <>
      <h2 className="text-base font-semibold">Funcionários</h2>
      <p className="mb-4 mt-1 text-sm text-text-secondary">
        <strong>{detail.stats.funcionarios} não desligados</strong> de {detail.employees.length} registros.
        A listagem inclui os vínculos encerrados.
      </p>
      <DetailList title="Funcionários da empresa" empty="Nenhum funcionário registrado para esta empresa."
        columns={["Nome", "CPF", "Cargo", "Departamento", "Status", "Último exame", "Próximo periódico"]}
        rows={detail.employees.map((employee) => ({
          id: employee.id,
          values: [employee.name, employee.cpf, employee.cargo, employee.dept,
            <Badge variant={EMP_STATUS_VARIANT[employee.status]}>{employee.status}</Badge>, employee.ultimo,
            <div className="flex flex-wrap items-center gap-1.5">{employee.proximo} <Badge variant={employee.periodico_variant}>{employee.periodico}</Badge></div>],
        }))} />
    </>
  );
}

function CompanyDetailPage({ id }: { id: string }) {
  const tabId = useId();
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const [tab, setTab] = useState(0);
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [userAction, setUserAction] = useState<UserAction | null>(null);
  const state = useApi<Detail>("admin", `/api/admin/companies/${id}`);

  function changeTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % TABS.length; break;
      case "ArrowLeft": next = (index - 1 + TABS.length) % TABS.length; break;
      case "Home": next = 0; break;
      case "End": next = TABS.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setTab(next);
    tabButtons.current[next]?.focus();
  }

  if (!state.data) {
    return state.error
      ? <ErrorBox message="Não foi possível carregar a ficha da empresa." onRetry={state.reload} />
      : <div role="status" aria-label="Carregando ficha da empresa"><Spinner full /></div>;
  }

  const detail = state.data;
  const { company, doctors, users } = detail;
  const activeAdmins = users.filter((user) => user.active && user.role === "Admin");
  const lastAdmin = userAction !== null && userAction.kind !== "invite" &&
    activeAdmins.length === 1 && userAction.user.id === activeAdmins[0].id;

  return (
    <div>
      <Breadcrumb items={[{ label: "Empresas", to: "/admin/companies" }, { label: company.razao }]} />
      <Card className="mb-6 p-4 sm:p-6">
        <div className="flex flex-col items-start justify-between gap-4 lg:flex-row">
          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary-subtle sm:h-16 sm:w-16">
              <Building2 className="h-7 w-7 text-primary" strokeWidth={1.5} />
            </div>
            <div className="min-w-0 break-words">
              <h1>{company.razao}</h1>
              <p className="mt-1 text-sm text-text-secondary">{company.fantasia} · CNPJ: {company.cnpj} · CNAE: {company.cnae}</p>
              <div className="mt-2"><Badge variant={RISK_VARIANT[company.risco]}>Grau de Risco: {company.risco}</Badge></div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant={company.status === "Ativa" ? "success" : "gray"} dot>{company.status}</Badge>
            <span className="text-xs text-text-muted">Desde {company.desde}</span>
            <button type="button" onClick={() => setEditing(true)} className={BTN.outline}>Editar</button>
          </div>
        </div>
      </Card>
      <div className="mb-4">
        {state.error && <ErrorBox message="Não foi possível atualizar a ficha. Os últimos dados carregados continuam visíveis." onRetry={state.reload} />}
      </div>
      <div role="tablist" aria-label="Ficha da empresa" className="mb-6 flex flex-wrap border-b border-border">
        {TABS.map((label, index) => (
          <button key={label} ref={(element) => { tabButtons.current[index] = element; }}
            type="button" role="tab" id={`${tabId}-tab-${index}`} aria-controls={`${tabId}-panel-${index}`}
            aria-selected={tab === index} tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)}
            onKeyDown={(event) => changeTab(event, index)}
            className={`min-h-11 border-b-2 px-3 py-2 text-sm font-medium transition-colors sm:px-5 ${tab === index
              ? "border-primary text-primary" : "border-transparent text-text-secondary hover:text-foreground"}`}>{label}</button>
        ))}
      </div>

      {TABS.map((label, index) => (
        <section key={label} role="tabpanel" id={`${tabId}-panel-${index}`}
          aria-labelledby={`${tabId}-tab-${index}`} tabIndex={0} hidden={tab !== index}>
          {tab === index && (() => {
            switch (index) {
              case 0: return <Overview detail={detail} />;
              case 1: return <Employees detail={detail} />;
              case 2: return (
                <>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-semibold">Médicos vinculados</h2>
                    <button type="button" onClick={() => setLinking(true)} className={BTN.outline}><Stethoscope className="h-4 w-4" /> Vincular médico</button>
                  </div>
                  <DetailList title="Médicos vinculados" empty="Esta empresa ainda não tem médicos vinculados."
                    columns={["Médico", "CRM", "Especialidade", "Coordenação do PCMSO", "Desde"]}
                    rows={doctors.map((doctor) => ({
                      id: doctor.id,
                      values: [
                        <div className="flex items-center gap-2"><Avatar name={doctor.name} solid /><span className="min-w-0 break-words">{doctor.name}</span></div>,
                        doctor.crm, doctor.esp, doctor.coord ? <Badge variant="primary">Coordenador PCMSO</Badge> : "—", doctor.desde,
                      ],
                    }))} />
                </>
              );
              default: return (
                <>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-semibold">Usuários do portal</h2>
                    <button type="button" onClick={() => setUserAction({ kind: "invite" })} className={BTN.outline}><UserCog className="h-4 w-4" /> Convidar usuário</button>
                  </div>
                  <DetailList title="Usuários do portal" empty="Nenhum usuário cadastrado para o portal desta empresa."
                    columns={["Nome", "E-mail", "Perfil", "Status", "Último acesso"]}
                    rows={users.map((user) => ({
                      id: user.id, muted: !user.active,
                      values: [
                        user.name, user.email,
                        <Badge variant={user.role === "Admin" ? "primary" : user.role === "Operador" ? "info" : "gray"}>{user.role}</Badge>,
                        <Badge variant={user.active ? "success" : "gray"} dot>{user.active ? "Ativo" : "Sem acesso"}</Badge>, user.acesso,
                      ],
                      menu: <CompanyMenu label={`Ações de ${user.name}`} items={[
                        { icon: ShieldCheck, label: "Alterar perfil", action: () => setUserAction({ kind: "role", user }) },
                        ...(user.active ? [
                          { icon: KeyRound, label: "Reenviar convite", action: () => setUserAction({ kind: "resend", user }) },
                          { icon: AtSign, label: "Alterar e-mail de login", action: () => setUserAction({ kind: "email", user }) },
                        ] : []),
                        { icon: user.active ? UserX : UserCheck, label: user.active ? "Remover acesso" : "Devolver acesso",
                          action: () => setUserAction({ kind: "access", user }), danger: user.active },
                      ]} />,
                    }))} />
                </>
              );
            }
          })()}
        </section>
      ))}
      {editing && <CompanyForm initial={company} onClose={() => setEditing(false)} onSaved={state.reload} />}
      {linking && <LinkCompanyDoctor companyId={company.id} doctors={doctors} onClose={() => setLinking(false)} onSaved={state.reload} />}
      {userAction && <CompanyUserDialog companyId={company.id} action={userAction} lastAdmin={lastAdmin}
        onClose={() => setUserAction(null)} onSaved={state.reload} />}
    </div>
  );
}

export function CompanyDetail() {
  const { id } = useParams();
  return id ? <CompanyDetailPage key={id} id={id} /> : null;
}
