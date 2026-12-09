/** AD15 — CATs registradas pelas empresas (S-2210). */
import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { CatDetailModal, CatStatusBadge } from "../../components/CatDetail";
import { Badge, BTN, Card, EmptyRow, fs, Loader, PageHeader, SearchInput, StatCard, Table, Td, Tr } from "../../components/ui";
import { useApi } from "../../lib/hooks";
import type { Cat, Company } from "../../lib/types";
import { SELECT } from "./Esocial";
import { useNavigate } from "react-router-dom";

export function Cats() {
  const navigate = useNavigate();
  const [company, setCompany] = useState("");
  const [q, setQ] = useState("");
  const [catId, setCatId] = useState<number | null>(null);
  const companies = useApi<Company[]>("admin", "/api/admin/companies");
  const state = useApi<Cat[]>("admin", `/api/admin/cats?company_id=${company}`);
  const cat = useApi<Cat>("admin", catId ? `/api/admin/cats/${catId}` : null);
  const all = state.data ?? [];
  const list = all.filter((c) => `${c.func} ${c.cpf} ${c.empresa} ${c.code}`.toLowerCase().includes(q.toLowerCase()));
  const year = new Date().getFullYear();

  return (
    <div>
      <PageHeader title="CAT" subtitle="Comunicações de Acidente de Trabalho registradas pelo RH das empresas">
        <select value={company} onChange={(e) => setCompany(e.target.value)} className={SELECT}>
          <option value="">Todas as empresas</option>
          {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.fantasia}</option>)}
        </select>
        <SearchInput value={q} onChange={setQ} placeholder="Funcionário, CPF ou empresa..." />
      </PageHeader>
      <Loader state={state}>{() => (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard label={`CATs em ${year}`} value={all.filter((c) => c.data_iso.startsWith(String(year))).length} icon={TriangleAlert} />
            <StatCard label="Pendentes no eSocial" value={all.filter((c) => !c.esocial_sent).length} />
            <StatCard label="Fora do prazo" value={all.filter((c) => c.status === "Fora do prazo").length} valueClass="text-destructive" />
            <StatCard label="Com afastamento" value={all.filter((c) => c.afastamento).length} />
          </div>
          <Card className="overflow-hidden">
            <Table headers={["CAT", "Acidentado", "Empresa", "Tipo", "Acidente", "Parte do corpo", "Prazo", "Situação"]}>
              {list.length === 0 && <EmptyRow cols={8} text="Nenhuma CAT registrada" />}
              {list.map((c) => (
                <Tr key={c.id} onClick={() => setCatId(c.id)}>
                  <Td muted>{c.code}</Td>
                  <Td strong>{c.func}<div className="text-text-muted" style={fs("xs")}>{c.cargo}</div></Td>
                  <Td muted>{c.empresa}</Td>
                  <Td><Badge variant={c.tipo_acidente === "Trajeto" ? "info" : c.tipo_acidente === "Típico" ? "warning" : "purple"}>{c.tipo_acidente}</Badge></Td>
                  <Td muted>{c.data}</Td>
                  <Td>{c.parte_corpo}{c.afastamento && <div className="text-warning" style={fs("xs")}>Com afastamento</div>}</Td>
                  <Td muted>{c.prazo}</Td>
                  <Td><CatStatusBadge cat={c} /></Td>
                </Tr>
              ))}
            </Table>
          </Card>
        </>
      )}</Loader>
      {catId && <CatDetailModal state={cat} onClose={() => setCatId(null)}
        footer={() => <>
          <button onClick={() => setCatId(null)} className={BTN.ghost}>Fechar</button>
          <button onClick={() => navigate("/admin/esocial?evento=S-2210")} className={BTN.primary}>Ir para o eSocial</button>
        </>} />}
    </div>
  );
}
