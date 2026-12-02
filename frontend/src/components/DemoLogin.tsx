/**
 * Entrada rápida (sem digitar login) nas contas de demonstração.
 * Só aparece quando o back-end está em modo demonstração (DEV_MODE=true e SEED_DEMO_DATA=true);
 * com dados reais, /api/auth/demo responde enabled=false e nada é exibido.
 */
import { useEffect, useState } from "react";
import { Zap } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, setToken, type Portal } from "../lib/api";
import { BTN, fs, R } from "./ui";

type DemoInfo = { enabled: boolean; accounts: Partial<Record<Portal, string>> };
let cache: Promise<DemoInfo> | null = null;

export const HOME_PATH: Record<Portal, string> = {
  admin: "/admin/dashboard", company: "/company/dashboard", doctor: "/doctor/dashboard", employee: "/employee/dashboard",
};

function useDemo() {
  const [info, setInfo] = useState<DemoInfo | null>(null);
  useEffect(() => {
    cache ??= api().get<DemoInfo>("/api/auth/demo").catch(() => ({ enabled: false, accounts: {} }));
    cache.then(setInfo);
  }, []);
  return info?.enabled ? info : null;
}

function useDemoLogin() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<Portal | null>(null);
  const [error, setError] = useState("");
  const enter = async (portal: Portal) => {
    setBusy(portal);
    setError("");
    try {
      const r = await api().post<{ access_token: string }>("/api/auth/demo-login", { portal });
      setToken(portal, r.access_token);
      navigate(HOME_PATH[portal]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  return { enter, busy, error };
}

/** Botão único, para a tela de login de um portal. */
export function DemoLoginButton({ portal }: { portal: Portal }) {
  const demo = useDemo();
  const { enter, busy, error } = useDemoLogin();
  const label = demo?.accounts[portal];
  if (!label) return null;
  return (
    <div className="mt-4">
      <button type="button" onClick={() => enter(portal)} disabled={busy !== null} className={`${BTN.outline} w-full`}>
        <Zap className="w-4 h-4" strokeWidth={1.5} /> {busy ? "Entrando..." : `Entrar sem login (demonstração: ${label})`}
      </button>
      {error && <p className="text-destructive mt-2 text-center" style={fs("sm")}>{error}</p>}
    </div>
  );
}

/** Lista com todos os portais, para a página inicial. */
export function DemoLoginPanel() {
  const demo = useDemo();
  const { enter, busy, error } = useDemoLogin();
  if (!demo) return null;
  const items: [Portal, string][] = [["admin", "Painel Administrativo"], ["company", "Portal da Empresa (RH)"],
    ["doctor", "Portal do Médico"], ["employee", "Área do Funcionário"]];
  return (
    <div className={`mt-6 p-4 bg-primary-subtle/40 border border-primary/20 text-left ${R}`}>
      <p className="flex items-center gap-2 text-primary mb-3" style={fs("sm", "semibold")}><Zap className="w-4 h-4" strokeWidth={1.5} /> Modo demonstração: entrar sem login</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {items.filter(([p]) => demo.accounts[p]).map(([p, title]) => (
          <button key={p} onClick={() => enter(p)} disabled={busy !== null}
            className={`p-3 bg-card border border-border hover:border-primary text-left transition-colors disabled:opacity-60 ${R}`}>
            <p style={fs("sm", "medium")}>{busy === p ? "Entrando..." : title}</p>
            <p className="text-text-muted" style={fs("xs", "normal")}>{demo.accounts[p]}</p>
          </button>
        ))}
      </div>
      {error && <p className="text-destructive mt-2" style={fs("sm")}>{error}</p>}
    </div>
  );
}
