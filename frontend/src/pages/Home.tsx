import { ChevronRight, Zap } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DemoLoginPanel } from "../components/DemoLogin";
import { BTN, fs, RC } from "../components/ui";

const PORTALS = [
  { label: "Painel Administrativo", path: "/admin/login", desc: "Gerenciamento da plataforma" },
  { label: "Portal da Empresa", path: "/company/login", desc: "RH e gestão de exames" },
  { label: "Portal do Médico", path: "/doctor/login", desc: "Agenda e consultas" },
  { label: "Área do Funcionário", path: "/employee", desc: "Histórico e documentos" },
];

export function Home() {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4"
      style={{ background: "linear-gradient(180deg, var(--login-gradient-from) 0%, var(--login-gradient-to) 100%)" }}>
      <div className="w-full max-w-[480px] text-center">
        <div className="flex items-center justify-center gap-2 mb-6">
          <div className="w-12 h-12 rounded-lg bg-primary flex items-center justify-center"><Zap className="w-6 h-6 text-primary-foreground" strokeWidth={1.5} /></div>
          <span style={{ ...fs("display", "bold"), color: "var(--primary)" }}>TeleConsult</span>
        </div>
        <p className="text-text-secondary mb-8" style={fs("base")}>Plataforma de telemedicina ocupacional da Consult Service</p>
        <div className="space-y-3">
          {PORTALS.map((p) => (
            <button key={p.path} onClick={() => navigate(p.path)}
              className={`w-full p-4 bg-card border border-border hover:border-border-hover transition-all text-left flex items-center justify-between group ${RC}`}>
              <div>
                <p style={fs("sm", "semibold")}>{p.label}</p>
                <p className="text-text-secondary" style={fs("xs", "normal")}>{p.desc}</p>
              </div>
              <ChevronRight className="w-5 h-5 text-text-muted group-hover:text-primary transition-colors" strokeWidth={1.5} />
            </button>
          ))}
        </div>
        <DemoLoginPanel />
        <p className="text-text-muted mt-8" style={fs("xs")}>© 2026 TeleConsult. Todos os direitos reservados.</p>
      </div>
    </div>
  );
}

export function NotFound() {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background px-4">
      <h1>Página não encontrada</h1>
      <p className="text-text-secondary mt-2" style={fs("base")}>A página que você procura não existe.</p>
      <button onClick={() => navigate("/")} className={`${BTN.primary} mt-6 px-6`}>Voltar ao início</button>
    </div>
  );
}
