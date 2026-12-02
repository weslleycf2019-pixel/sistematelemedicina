/**
 * /reset-password?token=... — aberta pelo link do e-mail "Redefinição de senha".
 * Cria a nova senha e manda a pessoa para o login do portal dela.
 */
import { useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { BTN, fs, INPUT, Logo, RC } from "../components/ui";
import { api, LOGIN_PATH, type Portal } from "../lib/api";

const MIN = 8;

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [f, setF] = useState({ next: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneRole, setDoneRole] = useState<Portal | null>(null);

  const problem =
    f.next && f.next.length < MIN ? `A senha precisa ter pelo menos ${MIN} caracteres.`
    : f.confirm && f.next !== f.confirm ? "A confirmação não confere com a nova senha."
    : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (problem || f.next.length < MIN || f.next !== f.confirm) return;
    setBusy(true);
    setError("");
    try {
      const r = await api().post<{ role: Portal }>("/api/auth/reset-password", { token, new_password: f.next });
      setDoneRole(r.role);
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
        <div className="flex justify-center mb-8"><Logo /></div>
        <div className={`bg-card border border-border p-8 ${RC}`}>
          {doneRole ? (
            <div className="text-center">
              <CheckCircle2 className="w-12 h-12 text-success mx-auto mb-3" strokeWidth={1.5} />
              <h2 className="mb-2">Senha redefinida</h2>
              <p className="text-text-secondary mb-6" style={fs("sm")}>Agora é só entrar com a nova senha.</p>
              <Link to={LOGIN_PATH[doneRole]} className={`${BTN.primary} w-full`}>Ir para o login</Link>
            </div>
          ) : !token ? (
            <div className="text-center">
              <h2 className="mb-2">Link incompleto</h2>
              <p className="text-text-secondary" style={fs("sm")}>Abra o link exatamente como veio no e-mail, ou peça um novo na tela de login em "Esqueci minha senha".</p>
            </div>
          ) : (
            <>
              <h2 className="text-center mb-6">Criar nova senha</h2>
              <form onSubmit={submit} className="space-y-4">
                <div>
                  <label className="block mb-1 text-secondary-foreground">Nova senha</label>
                  <input type="password" required autoFocus autoComplete="new-password" value={f.next}
                    onChange={(e) => setF({ ...f, next: e.target.value })} className={INPUT} />
                </div>
                <div>
                  <label className="block mb-1 text-secondary-foreground">Confirmar nova senha</label>
                  <input type="password" required autoComplete="new-password" value={f.confirm}
                    onChange={(e) => setF({ ...f, confirm: e.target.value })} className={INPUT} />
                </div>
                <p className={problem ? "text-destructive" : "text-text-muted"} style={fs("xs")}>{problem ?? `Mínimo de ${MIN} caracteres.`}</p>
                {error && <p className="text-destructive" style={fs("sm")}>{error}</p>}
                <button type="submit" disabled={busy || !!problem || f.next.length < MIN || f.next !== f.confirm} className={`${BTN.primary} w-full`}>
                  {busy ? "Salvando..." : "Salvar nova senha"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
