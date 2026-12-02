import { ArrowUpRight, Building2, FileCheck, Users, Video } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Avatar, Badge, Card, fs, Loader, StatCard, STATUS_VARIANT, Table, Td, Tr, TYPE_VARIANT } from "../../components/ui";
import { useApi } from "../../lib/hooks";
import type { Consultation } from "../../lib/types";

type Data = {
  stats: { empresas_ativas: number; consultas_hoje: number; em_andamento: number; funcionarios: number; novos_mes: number; asos_mes: number };
  recentes: Consultation[];
  atividade: { time: string; text: string; detail: string }[];
  pendencias: { asos_pendentes: number; periodicos_vencidos: number; esocial_pendente: number };
};

export function Dashboard() {
  const navigate = useNavigate();
  const state = useApi<Data>("admin", "/api/admin/dashboard");
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  return (
    <Loader state={state}>{(d) => (
      <div>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 md:mb-8 gap-2">
          <h1 style={fs("display", "bold")}>Dashboard</h1>
          <span className="text-text-secondary" style={fs("sm")}>{today}</span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5 mb-6 md:mb-8">
          <StatCard label="Empresas Ativas" value={d.stats.empresas_ativas} icon={Building2} />
          <StatCard label="Consultas Hoje" value={d.stats.consultas_hoje} icon={Video} sub={`${d.stats.em_andamento} em andamento`} subClass="text-warning" />
          <StatCard label="Funcionários Cadastrados" value={d.stats.funcionarios.toLocaleString("pt-BR")} icon={Users}
            sub={<><ArrowUpRight className="w-3.5 h-3.5 inline mr-0.5" />+{d.stats.novos_mes} este mês</>} subClass="text-success" />
          <StatCard label="ASOs Emitidos (mês)" value={d.stats.asos_mes} icon={FileCheck} />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 mb-6 md:mb-8">
          <Card className="xl:col-span-3 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h3>Consultas Recentes</h3>
              <button onClick={() => navigate("/admin/consultations")} className="text-primary hover:underline" style={fs("sm", "normal")}>Ver todas</button>
            </div>
            <Table headers={["Médico", "Paciente", "Empresa", "Tipo", "Status"]}>
              {d.recentes.map((c) => (
                <Tr key={c.id} onClick={() => navigate("/admin/consultations")}>
                  <Td><div className="flex items-center gap-2"><Avatar name={c.medico} size="w-7 h-7" />{c.medico}</div></Td>
                  <Td>{c.func}</Td>
                  <Td muted>{c.empresa}</Td>
                  <Td><Badge variant={TYPE_VARIANT[c.tipo]}>{c.tipo}</Badge></Td>
                  <Td><Badge variant={STATUS_VARIANT[c.status]} dot>{c.status}</Badge></Td>
                </Tr>
              ))}
            </Table>
          </Card>
          <Card className="xl:col-span-2">
            <div className="px-5 py-4 border-b border-border"><h3>Atividade Hoje</h3></div>
            <div className="p-4 overflow-y-auto" style={{ maxHeight: 380 }}>
              {d.atividade.length === 0 ? <p className="text-text-muted text-center py-8" style={fs("sm")}>Nenhuma atividade hoje</p> : (
                <div className="relative pl-6">
                  <div className="absolute left-2 top-1 bottom-1 w-0.5 bg-primary/20" />
                  {d.atividade.map((a, i) => (
                    <div key={i} className="relative mb-5 last:mb-0">
                      <div className="absolute -left-[18px] top-1.5 w-2.5 h-2.5 rounded-full bg-primary border-2 border-card" />
                      <p className="text-text-muted" style={fs("xs")}>{a.time}</p>
                      <p className="text-foreground mt-0.5" style={fs("sm")}>{a.text}</p>
                      <p className="text-text-muted" style={fs("xs")}>{a.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>

        <Card className="p-5">
          <h3 className="mb-4">Pendências</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { label: "ASOs Pendentes", value: d.pendencias.asos_pendentes, desc: "consultas finalizadas sem ASO", danger: false, icon: "⚠️" },
              { label: "Periódicos Vencidos", value: d.pendencias.periodicos_vencidos, desc: "funcionários com exame atrasado", danger: true, icon: "🔴" },
              { label: "eSocial Pendente", value: d.pendencias.esocial_pendente, desc: "ASOs não enviados", danger: false, icon: "⏱️" },
            ].map((p) => (
              <div key={p.label} className={`p-4 border rounded-[var(--radius-card)] ${p.danger ? "border-destructive/20 bg-destructive/5" : "border-warning/20 bg-warning/5"}`}>
                <div className="flex items-center gap-2 mb-2"><span>{p.icon}</span><span style={fs("sm", "semibold")}>{p.label}</span></div>
                <p className={p.danger ? "text-destructive" : "text-warning"} style={fs("display", "bold")}>{p.value}</p>
                <p className="text-text-secondary" style={fs("xs")}>{p.desc}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    )}</Loader>
  );
}
