/**
 * Tela de login reaproveitada pelos portais Admin, Empresa e Médico.
 * Envia email+senha para /api/auth/login, guarda o token e redireciona.
 * "Esqueci minha senha" troca o formulário para o pedido do link de redefinição.
 */
import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, setToken, type Portal } from "../lib/api";
import { DemoLoginButton } from "./DemoLogin";
import { BTN, fs, INPUT, Logo, RC } from "./ui";

export function LoginPage({ portal, badge, title, placeholder, redirect, footer = "© 2026 TeleConsult. Todos os direitos reservados." }: {
  portal: Exclude<Portal, "employee">; badge: ReactNode; title: string; placeholder: string; redirect: string; footer?: string;
}) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");

  const switchMode = (m: "login" | "forgot") => { setMode(m); setError(""); setInfo(""); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      if (mode === "forgot") {
        const r = await api().post<{ message: string; dev_url?: string }>("/api/auth/forgot-password", { email });
        setInfo(r.dev_url ? `${r.message} (modo DEV: ${r.dev_url})` : r.message);
      } else {
        const r = await api().post<{ access_token: string }>("/api/auth/login", { email, password, portal });
        setToken(portal, r.access_token);
        navigate(redirect);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4"
      style={{ background: "linear-gradient(180deg, var(--login-gradient-from) 0%, var(--login-gradient-to) 100%)" }}>
      <div className="w-full max-w-[400px]">
        <div className="flex flex-col items-center mb-8">
          <Logo />
          {badge}
        </div>
        <div className={`bg-card border border-border p-8 ${RC}`}>
          <h2 className="text-center mb-2">{mode === "forgot" ? "Redefinir senha" : title}</h2>
          {mode === "forgot" && (
            <p className="text-center text-text-secondary mb-4" style={fs("sm")}>Informe seu e-mail de acesso. Enviaremos um link para você criar uma nova senha.</p>
          )}
          <form onSubmit={submit} className="space-y-4 mt-4">
            <div>
              <label className="block mb-1 text-secondary-foreground">Email</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} placeholder={placeholder} autoComplete="username" />
            </div>
            {mode === "login" && (
              <div>
                <label className="block mb-1 text-secondary-foreground">Senha</label>
                <div className="relative">
                  <input type={show ? "text" : "password"} required value={password} onChange={(e) => setPassword(e.target.value)}
                    className={`${INPUT} pr-10`} placeholder="********" autoComplete="current-password" />
                  <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-foreground"
                    aria-label={show ? "Ocultar senha" : "Mostrar senha"}>
                    {show ? <EyeOff className="w-4 h-4" strokeWidth={1.5} /> : <Eye className="w-4 h-4" strokeWidth={1.5} />}
                  </button>
                </div>
                <button type="button" onClick={() => switchMode("forgot")} className="text-primary mt-2 hover:underline" style={fs("sm", "normal")}>
                  Esqueci minha senha
                </button>
              </div>
            )}
            {error && <p className="text-destructive" style={fs("sm")}>{error}</p>}
            {info && <p className="text-info" style={fs("sm")}>{info}</p>}
            <button type="submit" disabled={busy} className={`${BTN.primary} w-full`}>
              {mode === "forgot" ? (busy ? "Enviando..." : "Enviar link") : (busy ? "Entrando..." : "Entrar")}
            </button>
            {mode === "forgot" && (
              <button type="button" onClick={() => switchMode("login")} className={`${BTN.ghost} w-full`}>
                <ArrowLeft className="w-4 h-4" strokeWidth={1.5} /> Voltar ao login
              </button>
            )}
          </form>
          {mode === "login" && <DemoLoginButton portal={portal} />}
        </div>
        <p className="text-center text-text-muted mt-4" style={fs("xs")}>{footer}</p>
      </div>
    </div>
  );
}
