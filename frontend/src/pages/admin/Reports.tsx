import { useCallback, useState } from "react";
import { Calendar, Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BTN, Card, Field, fs, INPUT, Loader, RC, Table, Td, Tr } from "../../components/ui";
import { useApi, useClickOutside } from "../../lib/hooks";

type Data = {
  range: { start: string; end: string };
  per_period: { name: string; value: number }[];
  by_type: { name: string; value: number; color: string }[];
  results: { month: string; apto: number; restricoes: number; inapto: number }[];
  heatmap: { days: string[]; hours: string[]; data: number[][] };
  companies: { name: string; exames: number; pendentes: number; vencidos: number; asos: number; valor: string }[];
  total: { exames: number; pendentes: number; vencidos: number; asos: number; valor: string };
};
const PERIODS = ["7 dias", "30 dias", "90 dias", "Este ano", "Personalizado"];
const tick = { fontSize: 12, fill: "var(--text-muted)" };

/** Gera um CSV com o resumo por empresa (abre direto no Excel). */
function exportCsv(d: Data) {
  const rows = [["Empresa", "Exames", "Pendentes", "Vencidos", "ASOs", "Valor"], ...d.companies.map((c) => [c.name, c.exames, c.pendentes, c.vencidos, c.asos, c.valor])];
  const csv = "﻿" + rows.map((r) => r.join(";")).join("\n");
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: "relatorio_empresas.csv" });
  a.click();
}

export function Reports() {
  const [period, setPeriod] = useState("30 dias");
  const [custom, setCustom] = useState(false);
  const [start, setStart] = useState(new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10));
  const [end, setEnd] = useState(new Date().toISOString().slice(0, 10));
  const [applied, setApplied] = useState({ start, end });
  const ref = useClickOutside<HTMLDivElement>(useCallback(() => setCustom(false), []));
  const qs = period === "Personalizado" ? `&start=${applied.start}&end=${applied.end}` : "";
  const state = useApi<Data>("admin", `/api/admin/reports?period=${encodeURIComponent(period)}${qs}`);

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
        <h1 style={fs("display", "bold")}>Relatórios</h1>
        <button onClick={() => state.data && exportCsv(state.data)} className={BTN.secondary}><Download className="w-4 h-4" strokeWidth={1.5} /> Exportar</button>
      </div>
      <div className="flex flex-wrap gap-2 mb-6 items-start relative">
        {PERIODS.map((p) => (
          <div key={p} className="relative" ref={p === "Personalizado" ? ref : undefined}>
            <button onClick={() => { setPeriod(p); setCustom(p === "Personalizado"); }} style={fs("sm", "medium")}
              className={`h-9 px-4 rounded-full flex items-center gap-1.5 transition-colors ${period === p ? "bg-primary text-primary-foreground" : "bg-card border border-border text-text-secondary hover:bg-surface-hover"}`}>
              {p === "Personalizado" && <Calendar className="w-3.5 h-3.5" strokeWidth={1.5} />}{p}
            </button>
            {p === "Personalizado" && custom && (
              <div className={`absolute left-0 top-full mt-2 bg-card border border-border z-50 p-4 w-[300px] ${RC}`}>
                <p className="text-text-secondary mb-3" style={{ ...fs("xs", "semibold"), textTransform: "uppercase", letterSpacing: "0.05em" }}>Período personalizado</p>
                <div className="space-y-3">
                  <Field label="Data início"><input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={INPUT} /></Field>
                  <Field label="Data fim"><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={INPUT} /></Field>
                  <button onClick={() => { setApplied({ start, end }); setCustom(false); }} className={`${BTN.primary} w-full h-9`}>Aplicar</button>
                </div>
              </div>
            )}
          </div>
        ))}
        {period === "Personalizado" && !custom && (
          <span className="text-text-secondary self-center ml-2" style={fs("sm")}>
            {new Date(applied.start + "T00:00").toLocaleDateString("pt-BR")} — {new Date(applied.end + "T00:00").toLocaleDateString("pt-BR")}
          </span>
        )}
      </div>

      <Loader state={state}>{(d) => (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <Card className="p-5">
              <h3 className="mb-4">Consultas por Período</h3>
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={d.per_period}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" tick={tick} /><YAxis tick={tick} allowDecimals={false} /><Tooltip />
                  <Bar dataKey="value" name="Consultas" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>
            <Card className="p-5">
              <h3 className="mb-4">Consultas por Tipo de Exame</h3>
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie data={d.by_type} cx="50%" cy="50%" innerRadius={60} outerRadius={90} dataKey="value" labelLine={false}>
                    {d.by_type.map((t) => <Cell key={t.name} fill={t.color} />)}
                  </Pie>
                  <Tooltip />
                  <Legend formatter={(v) => <span style={{ ...fs("xs"), color: "var(--text-secondary)" }}>{v}</span>} />
                </PieChart>
              </ResponsiveContainer>
            </Card>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <Card className="p-5">
              <h3 className="mb-4">Resultados por Mês</h3>
              <div className="space-y-2">
                {d.results.length === 0 && <p className="text-text-muted" style={fs("sm")}>Sem resultados no período</p>}
                {d.results.map((r) => (
                  <div key={r.month} className="flex items-center gap-2 mb-1">
                    <span className="w-14 text-text-muted" style={fs("xs")}>{r.month}</span>
                    <div className="flex-1 flex h-5 rounded overflow-hidden bg-secondary">
                      <div className="bg-success" style={{ width: `${r.apto}%` }} title={`Apto ${r.apto}%`} />
                      <div className="bg-warning" style={{ width: `${r.restricoes}%` }} title={`Restrições ${r.restricoes}%`} />
                      <div className="bg-destructive" style={{ width: `${r.inapto}%` }} title={`Inapto ${r.inapto}%`} />
                    </div>
                  </div>
                ))}
                <div className="flex items-center gap-4 mt-3">
                  {[{ l: "Apto", c: "bg-success" }, { l: "Restrições", c: "bg-warning" }, { l: "Inapto", c: "bg-destructive" }].map((x) => (
                    <div key={x.l} className="flex items-center gap-1.5"><div className={`w-3 h-3 rounded-sm ${x.c}`} /><span className="text-text-muted" style={fs("xs")}>{x.l}</span></div>
                  ))}
                </div>
              </div>
            </Card>
            <Card className="p-5">
              <h3 className="mb-4">Horários de Pico</h3>
              <div className="overflow-x-auto">
                <div className="flex gap-1">
                  <div className="flex flex-col gap-1 pt-5">
                    {d.heatmap.days.map((day) => <div key={day} className="h-6 flex items-center text-text-muted" style={fs("xs")}>{day}</div>)}
                  </div>
                  <div>
                    <div className="flex gap-1 mb-1">{d.heatmap.hours.map((h) => <div key={h} className="w-6 text-center text-text-muted" style={{ fontSize: 9 }}>{h}</div>)}</div>
                    {d.heatmap.data.map((row, i) => (
                      <div key={i} className="flex gap-1 mb-1">
                        {row.map((v, j) => (
                          <div key={j} className="w-6 h-6 rounded-sm" title={`${d.heatmap.days[i]} ${d.heatmap.hours[j]} — ${v} consultas`}
                            style={{ background: v === 0 ? "var(--secondary)" : `color-mix(in srgb, var(--primary) ${Math.min(v * 25, 100)}%, var(--primary-subtle))` }} />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          </div>
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-border"><h3>Resumo por Empresa</h3></div>
            <Table headers={["Empresa", "Exames", "Pendentes", "Vencidos", "ASOs", "Valor"]}>
              {d.companies.map((c) => (
                <Tr key={c.name}>
                  <Td strong>{c.name}</Td><Td>{c.exames}</Td><Td>{c.pendentes}</Td>
                  <Td><span className={c.vencidos > 3 ? "text-destructive font-semibold" : ""}>{c.vencidos}</span></Td>
                  <Td>{c.asos}</Td><Td muted>{c.valor}</Td>
                </Tr>
              ))}
              <tr className="bg-table-header-bg" style={fs("sm", "bold")}>
                <td className="px-4 py-3">Total</td><td className="px-4 py-3">{d.total.exames}</td><td className="px-4 py-3">{d.total.pendentes}</td>
                <td className="px-4 py-3">{d.total.vencidos}</td><td className="px-4 py-3">{d.total.asos}</td><td className="px-4 py-3">{d.total.valor}</td>
              </tr>
            </Table>
          </Card>
        </>
      )}</Loader>
    </div>
  );
}
