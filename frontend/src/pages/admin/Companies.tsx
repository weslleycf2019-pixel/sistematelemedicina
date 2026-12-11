import { useRef, useState } from "react";
import { Ban, Building2, Eye, Pencil, Plus, Search, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import {
  Badge, BTN, Card, ErrorBox, INPUT,
  PageHeader, RISK_VARIANT, Spinner, Table, TableFooter, Td, Tr,
} from "../../components/ui";
import { api } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Company } from "../../lib/types";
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
