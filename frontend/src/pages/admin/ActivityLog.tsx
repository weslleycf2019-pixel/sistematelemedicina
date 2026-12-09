import { useState } from "react";
import { Building2, CircleDollarSign, FileCheck, Shield, TriangleAlert, Users, Video } from "lucide-react";
import { Card, fs, Loader, Pills, SearchInput } from "../../components/ui";
import { useApi } from "../../lib/hooks";

type Group = { date: string; entries: { time: string; type: string; desc: string; user: string; empresa: string }[] };
const TYPES = ["Todos", "Consultas", "ASO", "CAT", "Funcionários", "Empresas", "Financeiro", "Auth"];
const STYLE: Record<string, { icon: typeof Video; color: string }> = {
  Consultas: { icon: Video, color: "text-primary bg-primary-subtle" },
  ASO: { icon: FileCheck, color: "text-success bg-success/10" },
  Funcionários: { icon: Users, color: "text-info bg-info/10" },
  Empresas: { icon: Building2, color: "text-admin-purple bg-admin-purple-light" },
  Auth: { icon: Shield, color: "text-warning bg-warning/10" },
  CAT: { icon: TriangleAlert, color: "text-destructive bg-destructive/10" },
  Financeiro: { icon: CircleDollarSign, color: "text-success bg-success/10" },
};

export function ActivityLog() {
  const [type, setType] = useState("Todos");
  const [q, setQ] = useState("");
  const state = useApi<Group[]>("admin", `/api/admin/activity?type=${encodeURIComponent(type)}&q=${encodeURIComponent(q)}`);
  return (
    <div>
      <div className="mb-6"><h1 style={fs("display", "bold")}>Log de Atividades</h1></div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-6">
        <div className="flex-1 sm:max-w-sm"><SearchInput value={q} onChange={setQ} placeholder="Buscar no log..." className="w-full" /></div>
        <Pills options={TYPES} value={type} onChange={setType} />
      </div>
      <Loader state={state}>{(groups) => (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            {groups.length === 0 && <p className="p-8 text-center text-text-muted" style={fs("sm")}>Nenhuma atividade encontrada</p>}
            {groups.map((g) => (
              <div key={g.date}>
                <div className="px-4 py-2 bg-table-header-bg border-b border-border"><span style={fs("sm", "semibold")}>{g.date}</span></div>
                {g.entries.map((e, i) => {
                  const s = STYLE[e.type] ?? STYLE.Auth;
                  return (
                    <div key={i} className="flex items-center gap-4 px-4 border-b border-border hover:bg-surface-hover transition-colors min-w-[760px]" style={{ height: "var(--table-row-height)" }}>
                      <span className="w-16 text-text-muted flex-shrink-0" style={fs("sm")}>{e.time}</span>
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${s.color}`}><s.icon className="w-4 h-4" strokeWidth={1.5} /></div>
                      <span className="w-24 flex-shrink-0 text-text-secondary" style={fs("xs", "medium")}>{e.type}</span>
                      <span className="flex-1" style={fs("sm")}>{e.desc}</span>
                      <span className="text-text-secondary w-32 flex-shrink-0 truncate" style={fs("sm")}>{e.user}</span>
                      <span className="text-text-muted w-24 flex-shrink-0 truncate" style={fs("sm")}>{e.empresa}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </Card>
      )}</Loader>
    </div>
  );
}
