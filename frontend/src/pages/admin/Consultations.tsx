import { useState } from "react";
import { Download, Eye, Video } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Badge, BTN, Card, ConsultStatusBadge, consultStatus, fs, Loader, Modal, PageHeader, R, ResultBadge, SearchInput, Table, TableFooter, Td, Tr, TYPE_VARIANT,
} from "../../components/ui";
import { downloadUrl } from "../../lib/api";
import { useApi } from "../../lib/hooks";
import type { Consultation } from "../../lib/types";

export function Consultations() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Consultation | null>(null);
  const state = useApi<Consultation[]>("admin", "/api/admin/consultations");
  const all = (state.data ?? []).filter((c) => consultStatus(c.status));
  const list = all.filter((c) => `${c.func} ${c.medico} ${c.empresa}`.toLowerCase().includes(q.toLowerCase()));
  const live = all.filter((c) => c.status === "Em andamento").length;

  return (
    <div>
      <PageHeader title="Consultas" subtitle={`${all.length} registros`}><SearchInput value={q} onChange={setQ} /></PageHeader>
      {live > 0 && (
        <div className={`mb-4 p-3 bg-primary-subtle border border-primary/20 flex items-center gap-2 ${R}`}>
          <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
          <span className="text-primary" style={fs("sm", "medium")}>{live} consultas em andamento</span>
        </div>
      )}
      <Loader state={state}>{() => (
        <Card className="overflow-hidden">
          <Table compact headers={["Funcionário", "Empresa", "Médico", "Tipo", "Data/Hora", "Duração", "Status", "Resultado", ""]}>
            {list.map((c) => (
              <Tr key={c.id} onClick={() => setSel(c)} className={c.live ? "border-l-2 border-l-success" : ""}>
                <Td px="px-3" strong>{c.func}</Td><Td px="px-3" muted>{c.empresa}</Td><Td px="px-3">{c.medico}</Td>
                <Td px="px-3"><Badge variant={TYPE_VARIANT[c.tipo]}>{c.tipo}</Badge></Td>
                <Td px="px-3" muted>{c.data}</Td><Td px="px-3" className="text-text-muted">{c.duracao}</Td>
                <Td px="px-3"><ConsultStatusBadge status={c.status} /></Td>
                <Td px="px-3"><ResultBadge value={c.resultado} /></Td>
                <Td px="px-3"><button className="p-1 text-text-muted hover:text-primary"><Eye className="w-4 h-4" strokeWidth={1.5} /></button></Td>
              </Tr>
            ))}
          </Table>
          <TableFooter shown={list.length} total={all.length} />
        </Card>
      )}</Loader>
      {sel && (
        <Modal title={sel.func} onClose={() => setSel(null)} width={520}
          subtitle={<div className="flex items-center gap-2 mt-1"><ConsultStatusBadge status={sel.status} /><Badge variant={TYPE_VARIANT[sel.tipo]}>{sel.tipo}</Badge></div>}
          footer={<><button onClick={() => setSel(null)} className={BTN.ghost}>Fechar</button>
            <button onClick={() => navigate(`/admin/employees/${sel.employee_id}`)} className={BTN.outline}>Ver ficha do funcionário</button></>}>
          <div className="grid grid-cols-2 gap-4">
            {[{ l: "Médico", v: sel.medico }, { l: "Empresa", v: sel.empresa }, { l: "Tipo de Exame", v: sel.tipo },
              { l: "Data/Hora", v: sel.data }, { l: "Duração", v: sel.duracao }, { l: "Resultado", v: <ResultBadge value={sel.resultado} /> }].map((r) => (
              <div key={r.l}><p className="text-text-muted mb-0.5" style={fs("xs")}>{r.l}</p><div style={fs("sm", "medium")}>{r.v}</div></div>
            ))}
          </div>
          {sel.status === "Em andamento" && (
            <div className={`mt-5 p-3 bg-success/10 border border-success/20 flex items-center gap-2 ${R}`}>
              <Video className="w-4 h-4 text-success" strokeWidth={1.5} /><span className="text-success" style={fs("sm", "medium")}>Consulta ao vivo</span>
            </div>
          )}
          {sel.aso_id && (
            <a href={downloadUrl(`/api/asos/${sel.aso_id}/pdf`, "admin")} className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary-subtle text-primary hover:bg-primary-subtle/80 rounded-full" style={fs("sm", "medium")}>
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} /> Baixar ASO
            </a>
          )}
        </Modal>
      )}
    </div>
  );
}
