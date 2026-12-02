import { useState } from "react";
import { ArrowRight, Calendar, ChartPie, FileCheck, Users, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Badge, BTN, Card, fs, Loader, R, RC, StatCard, STATUS_VARIANT, Table, Td, Tr, TYPE_VARIANT } from "../../components/ui";
import { useApi } from "../../lib/hooks";
import type { Consultation, Employee } from "../../lib/types";

type Data = {
  stats: { funcionarios: number; agendados: number; hoje: number; em_dia_pct: number; asos_mes: number };
  alerts: { vencidos: number; vencendo: number };
  hoje: Consultation[];
  pendencias: Employee[];
  pendencias_total: number;
};

export function Dashboard() {
  const navigate = useNavigate();
  const [showAlert, setShowAlert] = useState(true);
  const state = useApi<Data>("company", "/api/company/dashboard");
  return (
    <Loader state={state}>{(d) => (
      <div>
        <h1 className="mb-6" style={fs("display", "bold")}>Dashboard</h1>
        {showAlert && (d.alerts.vencidos > 0 || d.alerts.vencendo > 0) && (
          <div className="space-y-2 mb-6">
            {d.alerts.vencidos > 0 && (
              <div className={`p-3 bg-destructive/10 border border-destructive/20 flex items-center justify-between ${R}`}>
                <div className="flex items-center gap-2">
                  <span className="text-destructive" style={fs("sm", "medium")}>{d.alerts.vencidos} funcionários com periódico vencido.</span>
                  <button onClick={() => navigate("/company/schedule")} className="text-destructive underline" style={fs("sm", "normal")}>Agende agora <ArrowRight className="w-3 h-3 inline" /></button>
                </div>
                <button onClick={() => setShowAlert(false)} className="text-destructive/60 hover:text-destructive"><X className="w-4 h-4" /></button>
              </div>
            )}
            {d.alerts.vencendo > 0 && <div className={`p-3 bg-warning/10 border border-warning/20 text-warning ${R}`} style={fs("sm")}>{d.alerts.vencendo} funcionários com periódico vencendo nos próximos 30 dias</div>}
          </div>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5 mb-6 md:mb-8">
          <StatCard label="Funcionários Ativos" value={d.stats.funcionarios} icon={Users} />
          <StatCard label="Exames Agendados" value={d.stats.agendados} icon={Calendar} sub={`${d.stats.hoje} para hoje`} />
          <StatCard label="Periódicos em Dia" value={`${d.stats.em_dia_pct}%`} icon={ChartPie} />
          <StatCard label="ASOs Emitidos (mês)" value={d.stats.asos_mes} icon={FileCheck} />
        </div>
        <Card className="p-5 mb-6">
          <h3 className="mb-4">Exames de Hoje</h3>
          {d.hoje.length === 0 ? <p className="text-text-muted text-center py-8" style={fs("sm")}>Nenhum exame agendado para hoje</p> : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {d.hoje.map((c) => (
                <div key={c.id} className={`p-4 border border-border hover:border-border-hover transition-colors ${RC}`}>
                  <div className="flex items-center justify-between mb-2"><span style={fs("sm", "medium")}>{c.func}</span><Badge variant={STATUS_VARIANT[c.status]} dot>{c.status}</Badge></div>
                  <Badge variant={TYPE_VARIANT[c.tipo]}>{c.tipo}</Badge>
                  <p className="text-text-secondary mt-2" style={fs("sm")}>{c.hora} · {c.medico}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h3>Pendências de Periódicos</h3>
            <button onClick={() => navigate("/company/schedule")} className={`${BTN.outline} h-9 px-3`} style={fs("sm")}>Agendar em lote</button>
          </div>
          <Table headers={["Funcionário", "Cargo", "Último Periódico", "Vencimento", "Status"]}>
            {d.pendencias.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-text-muted" style={fs("sm")}>Todos os periódicos estão em dia 🎉</td></tr>}
            {d.pendencias.map((e) => (
              <Tr key={e.id}><Td strong>{e.name}</Td><Td muted>{e.cargo}</Td><Td muted>{e.ultimo_data}</Td><Td>{e.proximo}</Td><Td><Badge variant={e.periodico_variant}>{e.periodico}</Badge></Td></Tr>
            ))}
          </Table>
          <div className="px-4 py-3 border-t border-border"><button onClick={() => navigate("/company/reports")} className="text-primary hover:underline" style={fs("sm", "normal")}>Ver todos ({d.pendencias_total})</button></div>
        </Card>
      </div>
    )}</Loader>
  );
}
