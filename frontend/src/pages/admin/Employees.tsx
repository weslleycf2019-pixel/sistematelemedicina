import { useState } from "react";
import { Ban, CalendarPlus, Download, Eye, Pencil } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { EmployeeEditModal } from "../../components/EmployeeForm";
import { ExamsPanel } from "../../components/ExamsPanel";
import {
  Badge, BTN, Breadcrumb, Card, ConfirmModal, EMP_STATUS_VARIANT, fs, InfoRows, Loader, PageHeader, R, RESULT_VARIANT,
  RowMenu, SearchInput, Table, TableFooter, Td, Tr, TYPE_VARIANT, initials,
} from "../../components/ui";
import { api, downloadUrl } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Company, Employee, EmployeeDetail } from "../../lib/types";

export function Employees() {
  const navigate = useNavigate();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [company, setCompany] = useState("");
  const [status, setStatus] = useState("");
  const [dismissing, setDismissing] = useState<Employee | null>(null);
  const companies = useApi<Company[]>("admin", "/api/admin/companies");
  const state = useApi<Employee[]>("admin", `/api/admin/employees?company_id=${company}&status=${encodeURIComponent(status)}`);
  const list = (state.data ?? []).filter((e) => e.name.toLowerCase().includes(q.toLowerCase()) || e.cpf.includes(q));
  const select = "h-10 px-3 bg-input-background border border-input focus:border-primary focus:outline-none " + R;

  const dismiss = async () => {
    if (!dismissing) return;
    await api("admin").post(`/api/admin/employees/${dismissing.id}/dismiss`);
    toast("Funcionário desligado");
    setDismissing(null);
    state.reload();
  };

  return (
    <div>
      <PageHeader title="Funcionários" subtitle={`${state.data?.length ?? 0} cadastrados`}>
        <SearchInput value={q} onChange={setQ} placeholder="Nome ou CPF..." />
        <select value={company} onChange={(e) => setCompany(e.target.value)} className={select}>
          <option value="">Todas as empresas</option>
          {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.fantasia}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={select}>
          <option value="">Todos os status</option><option>Ativo</option><option>Afastado</option><option>Desligado</option>
        </select>
      </PageHeader>
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <Table headers={["Nome", "CPF", "Empresa", "Cargo", "Status", "Último Exame", "Periódico", ""]}>
            {list.map((e) => (
              <Tr key={e.id} onClick={() => navigate(`/admin/employees/${e.id}`)}>
                <Td strong>{e.name}</Td><Td muted>{e.cpf}</Td><Td muted>{e.empresa}</Td><Td>{e.cargo}</Td>
                <Td><Badge variant={EMP_STATUS_VARIANT[e.status]}>{e.status}</Badge></Td>
                <Td muted>{e.ultimo_data}</Td>
                <Td><Badge variant={e.periodico_variant}>{e.periodico}</Badge></Td>
                <Td><RowMenu items={[
                  { icon: Eye, label: "Ver ficha completa", action: () => navigate(`/admin/employees/${e.id}`) },
                  { icon: Pencil, label: "Editar dados", action: () => navigate(`/admin/employees/${e.id}?edit=1`) },
                  { icon: CalendarPlus, label: "Agendar exame", action: () => toast("O agendamento é feito pelo RH no Portal da Empresa") },
                  ...(e.status !== "Desligado" ? [{ icon: Ban, label: "Desligar funcionário", action: () => setDismissing(e), danger: true }] : []),
                ]} /></Td>
              </Tr>
            ))}
          </Table>
          <TableFooter shown={list.length} total={state.data?.length ?? 0} />
        </Card>
      )}</Loader>
      {dismissing && (
        <ConfirmModal title="Confirmar Desligamento" icon={<Ban className="w-6 h-6" strokeWidth={1.5} />} confirmLabel="Confirmar Desligamento"
          message={<>Tem certeza que deseja desligar o funcionário <strong className="text-foreground">{dismissing.name}</strong>?</>}
          warning='Esta ação irá alterar o status do funcionário para "Desligado". Um exame demissional deverá ser agendado.'
          onConfirm={dismiss} onClose={() => setDismissing(null)} />
      )}
    </div>
  );
}

/** Ficha do funcionário — usada no Admin (e reaproveitável no RH). */
export function EmployeeDetailView({ portal, data, onEdit, backTo }: { portal: "admin" | "company"; data: EmployeeDetail; onEdit: () => void; backTo: string }) {
  const e = data.employee;
  return (
    <div>
      <Breadcrumb items={[{ label: "Funcionários", to: backTo }, { label: e.name }]} />
      <Card className="p-6 mb-6">
        <div className="flex flex-col md:flex-row items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 rounded-full bg-primary-subtle flex items-center justify-center"><span style={{ ...fs("h2", "semibold"), color: "var(--primary)" }}>{initials(e.name)}</span></div>
            <div>
              <h1>{e.name}</h1>
              <p className="text-text-secondary mt-1" style={fs("sm")}>CPF: {e.cpf}</p>
              <div className="mt-2"><Badge variant={EMP_STATUS_VARIANT[e.status]} dot>{e.status} na {e.empresa}</Badge></div>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-6 text-center">
              <div><p style={fs("h2", "bold")}>{e.exames}</p><p className="text-text-muted" style={fs("xs")}>exames</p></div>
              <div><p style={fs("h2", "bold")}>{e.asos}</p><p className="text-text-muted" style={fs("xs")}>ASOs</p></div>
              <div><p className="text-text-muted" style={fs("xs")}>Desde</p><p style={fs("sm", "medium")}>{e.admissao}</p></div>
            </div>
            <button onClick={onEdit} className={BTN.outline}>Editar</button>
          </div>
        </div>
      </Card>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div>
          <h3 className="mb-4">Histórico de Exames</h3>
          {data.history.length === 0 ? <Card className="p-6 text-center text-text-muted" style={fs("sm")}>Nenhum exame realizado</Card> : (
            <div className="relative pl-6">
              <div className="absolute left-2 top-2 bottom-2 w-0.5 bg-primary/20" />
              {data.history.map((h) => (
                <div key={h.id} className="relative mb-5 last:mb-0">
                  <div className="absolute -left-[18px] top-2 w-3 h-3 rounded-full bg-primary border-2 border-card" />
                  <Card className="p-4">
                    <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
                      <h3>{h.date}</h3>
                      <div className="flex items-center gap-2"><Badge variant={TYPE_VARIANT[h.type]}>{h.type}</Badge><Badge variant={RESULT_VARIANT[h.result]}>{h.result}</Badge></div>
                    </div>
                    <p className="text-text-secondary" style={fs("sm")}>{h.doctor}</p>
                    <p className="text-text-muted" style={fs("xs")}>Duração: {h.duration}</p>
                    {h.restrictions && <div className={`mt-2 p-2 bg-warning/10 border border-warning/20 ${R}`} style={fs("sm")}><span className="text-warning">Restrições: {h.restrictions}</span></div>}
                    {h.aso_id && (
                      <a href={downloadUrl(`/api/asos/${h.aso_id}/pdf`, portal)} className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 bg-primary-subtle text-primary hover:bg-primary-subtle/80 rounded-full" style={fs("xs", "medium")}>
                        <Download className="w-3 h-3" strokeWidth={1.5} /> ASO
                      </a>
                    )}
                  </Card>
                </div>
              ))}
            </div>
          )}
        </div>
        <div>
          <h3 className="mb-4">Dados do Funcionário</h3>
          <div className="space-y-5">
            <Card className="p-5">
              <h4 className="mb-3" style={fs("sm", "semibold")}>Dados Pessoais</h4>
              <InfoRows rows={[{ l: "Nome", v: e.name }, { l: "CPF", v: e.cpf }, { l: "RG", v: e.rg }, { l: "Data Nascimento", v: e.nascimento },
                { l: "Sexo", v: e.sexo }, { l: "Email", v: e.email || "—" }, { l: "Telefone", v: e.telefone || "—" }]} />
            </Card>
            <Card className="p-5">
              <h4 className="mb-3" style={fs("sm", "semibold")}>Informações Ocupacionais</h4>
              <InfoRows rows={[{ l: "Empresa", v: e.empresa_razao }, { l: "Departamento", v: e.dept }, { l: "Cargo", v: e.cargo }, { l: "Data Admissão", v: e.admissao }]} />
              <div className="mt-3">
                <p className="text-text-secondary mb-2" style={fs("sm")}>Riscos Ocupacionais</p>
                <div className="flex flex-wrap gap-1.5">
                  {e.riscos.length ? e.riscos.map((r) => <Badge key={r.id} variant={r.type}>{r.name} ({r.tipo})</Badge>) : <span className="text-text-muted" style={fs("sm")}>Nenhum risco vinculado</span>}
                </div>
              </div>
            </Card>
            <Card className="p-5">
              <ExamsPanel portal={portal} employeeId={e.id} />
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

export function EmployeeDetail() {
  const { id } = useParams();
  const [editing, setEditing] = useState(new URLSearchParams(location.search).has("edit"));
  const state = useApi<EmployeeDetail>("admin", `/api/admin/employees/${id}`);
  return (
    <Loader state={state}>{(d) => (
      <>
        <EmployeeDetailView portal="admin" data={d} onEdit={() => setEditing(true)} backTo="/admin/employees" />
        {editing && <EmployeeEditModal portal="admin" employee={d.employee} onClose={() => setEditing(false)} onSaved={state.reload} />}
      </>
    )}</Loader>
  );
}
