/** E13 — Ficha da empresa: dados cadastrais, médicos, usuários do portal e documentos de SST. */
import { Building2, Download, FolderOpen, Stethoscope, Users } from "lucide-react";
import { Badge, Card, EmptyRow, fs, InfoRows, Loader, RISK_VARIANT, Table, Td, Tr, Avatar } from "../../components/ui";
import { downloadUrl } from "../../lib/api";
import { useApi } from "../../lib/hooks";
import type { Company, SstDoc } from "../../lib/types";

type Sheet = {
  company: Company;
  stats: { funcionarios: number; departamentos: number; em_dia: number; vencidos: number };
  doctors: { id: number; name: string; crm: string; esp: string; coord: boolean; desde: string }[];
  users: { id: number; name: string; email: string; role: string; active: boolean; acesso: string }[];
  documents: SstDoc[];
};

export function CompanySheet() {
  const state = useApi<Sheet>("company", "/api/company/company");
  return (
    <Loader state={state}>{(d) => {
      const c = d.company;
      return (
        <div>
          <Card className="p-6 mb-6">
            <div className="flex flex-col md:flex-row items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-16 h-16 rounded-lg bg-primary-subtle flex items-center justify-center flex-shrink-0"><Building2 className="w-8 h-8 text-primary" strokeWidth={1.5} /></div>
                <div>
                  <h1>{c.razao}</h1>
                  <p className="text-text-secondary" style={fs("sm")}>{c.fantasia} · CNPJ: {c.cnpj} · CNAE: {c.cnae}</p>
                  <div className="mt-2 flex gap-2"><Badge variant={RISK_VARIANT[c.risco]}>Grau de Risco: {c.risco}</Badge><Badge variant={c.status === "Ativa" ? "success" : "gray"} dot>{c.status}</Badge></div>
                </div>
              </div>
              <span className="text-text-muted" style={fs("xs")}>Cliente desde {c.desde}</span>
            </div>
          </Card>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {[{ l: "Funcionários ativos", v: d.stats.funcionarios }, { l: "Departamentos", v: d.stats.departamentos },
              { l: "Periódicos em dia", v: d.stats.em_dia }, { l: "Periódicos vencidos", v: d.stats.vencidos, danger: true }].map((s) => (
              <Card key={s.l} className="p-4"><p className="text-text-secondary" style={fs("sm")}>{s.l}</p><p className={s.danger && s.v ? "text-destructive" : ""} style={fs("h1", "bold")}>{s.v}</p></Card>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6 items-start">
            <Card className="p-5">
              <h3 className="mb-3">Dados cadastrais</h3>
              <InfoRows rows={[{ l: "Razão Social", v: c.razao }, { l: "Nome Fantasia", v: c.fantasia }, { l: "CNPJ", v: c.cnpj },
                { l: "CNAE", v: c.cnae }, { l: "Grau de Risco (NR-4)", v: String(c.risco) }, { l: "Endereço", v: c.endereco },
                { l: "Cidade/UF", v: c.cidade ? `${c.cidade}/${c.estado}` : "—" }, { l: "Telefone", v: c.telefone }, { l: "Email", v: c.email }]} />
              <p className="text-text-muted mt-3" style={fs("xs")}>Algum dado errado? Peça a correção à ConsultService.</p>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 flex items-center gap-2"><Stethoscope className="w-5 h-5 text-primary" strokeWidth={1.5} /> Médicos que atendem a empresa</h3>
              {d.doctors.length === 0 ? <p className="text-text-muted" style={fs("sm")}>Nenhum médico vinculado</p> : (
                <div className="space-y-3">
                  {d.doctors.map((m) => (
                    <div key={m.id} className="flex items-center gap-3">
                      <Avatar name={m.name} size="w-9 h-9" />
                      <div className="flex-1 min-w-0">
                        <p style={fs("sm", "medium")}>{m.name}</p>
                        <p className="text-text-muted" style={fs("xs")}>{m.crm} · {m.esp} · desde {m.desde}</p>
                      </div>
                      {m.coord && <Badge variant="primary">Coordenador do PCMSO</Badge>}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
          <Card className="overflow-hidden mb-6">
            <div className="px-5 py-4 border-b border-border flex items-center gap-2"><FolderOpen className="w-5 h-5 text-primary" strokeWidth={1.5} /><h3>Documentos de SST</h3></div>
            <Table headers={["Documento", "Tipo", "Validade", "Situação", "Enviado em", ""]}>
              {d.documents.length === 0 && <EmptyRow cols={6} text="A ConsultService ainda não enviou documentos (PGR, PCMSO, LTCAT...)" />}
              {d.documents.map((x) => (
                <Tr key={x.id}>
                  <Td strong>{x.name}<div className="text-text-muted" style={fs("xs")}>{x.size}{x.notes ? ` · ${x.notes}` : ""}</div></Td>
                  <Td><Badge variant="primary">{x.tipo}</Badge></Td>
                  <Td muted>{x.valid_until}</Td>
                  <Td><Badge variant={x.status_variant} dot>{x.status}</Badge></Td>
                  <Td muted>{x.uploaded_at}</Td>
                  <Td><a href={downloadUrl(`/api/sst-documents/${x.id}/download`, "company")} className="p-1.5 text-primary hover:bg-primary-subtle/30 rounded inline-flex" title="Baixar"><Download className="w-4 h-4" strokeWidth={1.5} /></a></Td>
                </Tr>
              ))}
            </Table>
          </Card>
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center gap-2"><Users className="w-5 h-5 text-primary" strokeWidth={1.5} /><h3>Usuários do portal</h3></div>
            <Table headers={["Nome", "Email", "Perfil", "Último acesso", "Situação"]}>
              {d.users.map((u) => (
                <Tr key={u.id}>
                  <Td strong>{u.name}</Td><Td muted>{u.email}</Td><Td><Badge variant="gray">{u.role}</Badge></Td><Td muted>{u.acesso}</Td>
                  <Td><Badge variant={u.active ? "success" : "gray"} dot>{u.active ? "Ativo" : "Sem acesso"}</Badge></Td>
                </Tr>
              ))}
            </Table>
          </Card>
        </div>
      );
    }}</Loader>
  );
}
