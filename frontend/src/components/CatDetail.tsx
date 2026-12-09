/** Detalhe de uma CAT (S-2210), usado no Portal da Empresa e no Painel Administrativo. */
import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import type { Cat } from "../lib/types";
import { Badge, fs, InfoRows, Loader, Modal, RC } from "./ui";

export function CatStatusBadge({ cat }: { cat: Pick<Cat, "status" | "status_variant"> }) {
  return <Badge variant={cat.status_variant} dot>{cat.status}</Badge>;
}

export function CatDetailModal({ state, onClose, footer }: {
  state: { data: Cat | null; error: string | null; loading: boolean; reload: () => void };
  onClose: () => void; footer?: (c: Cat) => ReactNode;
}) {
  const c = state.data;
  return (
    <Modal title={c ? `${c.code} · ${c.func}` : "CAT"} subtitle={c ? `${c.empresa} · registrada por ${c.registrada_por} em ${c.registrada_em}` : undefined}
      onClose={onClose} width={680}
      icon={<div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center"><TriangleAlert className="w-5 h-5 text-destructive" strokeWidth={1.5} /></div>}
      footer={c && footer ? footer(c) : undefined}>
      <Loader state={state}>{(c) => (
        <div className="space-y-5">
          <div className="flex items-center gap-2 flex-wrap">
            <CatStatusBadge cat={c} />
            <Badge variant="info">{c.tipo_cat}</Badge>
            <Badge variant="gray">{c.tipo_acidente}</Badge>
            {c.afastamento && <Badge variant="warning">Com afastamento</Badge>}
            {c.obito && <Badge variant="danger">Óbito</Badge>}
          </div>
          <Section title="Acidentado">
            <InfoRows rows={[{ l: "Nome", v: c.func }, { l: "CPF", v: c.cpf }, { l: "Cargo", v: c.cargo }, { l: "Empresa", v: c.empresa }]} />
          </Section>
          <Section title="Acidente">
            <InfoRows rows={[
              { l: "Data e hora", v: c.data }, { l: "Horas trabalhadas antes", v: c.horas_trabalhadas ?? "—" },
              { l: "Local", v: c.local ?? "—" }, { l: "Parte do corpo", v: `${c.parte_corpo}${c.lateralidade && c.lateralidade !== "—" ? ` (${c.lateralidade})` : ""}` },
              { l: "Agente causador", v: c.agente_causador ?? "—" }, { l: "Registro policial", v: c.registro_policial ? "Sim" : "Não" },
            ]} />
            <p className="text-text-secondary mt-3" style={fs("sm")}>{c.descricao}</p>
          </Section>
          <Section title="Atestado médico">
            <InfoRows rows={[
              { l: "Atendimento", v: c.atendimento_em ?? "—" }, { l: "Médico", v: c.medico_nome ?? "—" }, { l: "CRM", v: c.medico_crm ?? "—" },
              { l: "CID", v: c.cid ?? "—" }, { l: "Diagnóstico", v: c.diagnostico ?? "—" },
            ]} />
          </Section>
          <Section title="eSocial (S-2210)">
            <InfoRows rows={[
              { l: "Prazo legal", v: c.prazo }, { l: "Situação", v: <CatStatusBadge cat={c} /> },
              { l: "Transmitida em", v: c.esocial_sent_at }, { l: "Recibo", v: c.esocial_receipt || "—" },
            ]} />
          </Section>
        </div>
      )}</Loader>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={`border border-border p-4 ${RC}`}>
      <h4 className="mb-2" style={fs("sm", "semibold")}>{title}</h4>
      {children}
    </div>
  );
}
