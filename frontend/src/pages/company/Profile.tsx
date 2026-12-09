/** E11 — Meu perfil (usuário do RH). */
import { useState } from "react";
import { Building2, KeyRound, Mail, Save, ShieldCheck } from "lucide-react";
import { ChangePasswordModal } from "../../components/ChangePasswordModal";
import { Badge, BTN, Card, Field, fs, INPUT, InfoRows, initials, Loader, PageHeader } from "../../components/ui";
import { api } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";

type Profile = {
  id: number; name: string; email: string; company_role: string; company: string; fantasia: string;
  last_login: string; created_at: string; password_changed: string;
};
const ROLE_TEXT: Record<string, string> = {
  Admin: "Acesso completo ao portal da empresa.",
  Operador: "Cadastra funcionários, agenda exames e registra CATs.",
  Visualizador: "Consulta informações, sem alterar cadastros.",
};

export function Profile() {
  const toast = useToast();
  const state = useApi<Profile>("company", "/api/company/profile");
  const [name, setName] = useState<string | null>(null);
  const [password, setPassword] = useState(false);
  const save = async () => {
    try {
      state.setData(await api("company").put<Profile>("/api/company/profile", { name }));
      setName(null);
      toast("Perfil atualizado");
    } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <Loader state={state}>{(p) => (
      <div>
        <PageHeader title="Meu Perfil" subtitle="Seus dados de acesso ao Portal da Empresa" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <Card className="p-6 text-center">
            <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center mx-auto mb-4">
              <span style={{ ...fs("h1", "semibold"), color: "var(--primary-foreground)" }}>{initials(p.name)}</span>
            </div>
            <h3>{p.name}</h3>
            <p className="text-text-secondary mt-0.5" style={fs("sm")}>Gestor de RH · {p.fantasia}</p>
            <div className="mt-3 flex justify-center"><Badge variant="primary">{p.company_role}</Badge></div>
            <p className="text-text-muted mt-2" style={fs("xs")}>{ROLE_TEXT[p.company_role] ?? ""}</p>
          </Card>
          <div className="lg:col-span-2 space-y-5">
            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3>Dados pessoais</h3>
                {name === null
                  ? <button onClick={() => setName(p.name)} className={`${BTN.outline} h-9`}>Editar</button>
                  : <div className="flex gap-2"><button onClick={() => setName(null)} className={`${BTN.ghost} h-9`}>Cancelar</button>
                      <button onClick={save} disabled={name.trim().length < 3} className={`${BTN.primary} h-9`}><Save className="w-4 h-4" /> Salvar</button></div>}
              </div>
              {name !== null ? (
                <Field label="Nome completo"><input value={name} onChange={(e) => setName(e.target.value)} className={INPUT} autoFocus /></Field>
              ) : (
                <InfoRows rows={[{ l: "Nome", v: p.name }, { l: "E-mail de login", v: p.email }, { l: "Perfil", v: p.company_role }, { l: "Usuário desde", v: p.created_at }]} />
              )}
              <p className="text-text-muted mt-3 flex items-center gap-1.5" style={fs("xs")}><Mail className="w-3.5 h-3.5" /> Para trocar o e-mail de login ou o perfil, fale com a ConsultService.</p>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-primary" strokeWidth={1.5} /> Segurança</h3>
              <InfoRows rows={[{ l: "Último acesso", v: p.last_login }, { l: "Senha alterada em", v: p.password_changed }]} />
              <button onClick={() => setPassword(true)} className={`${BTN.secondary} mt-4`}><KeyRound className="w-4 h-4" strokeWidth={1.5} /> Trocar senha</button>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 flex items-center gap-2"><Building2 className="w-5 h-5 text-primary" strokeWidth={1.5} /> Empresa</h3>
              <InfoRows rows={[{ l: "Razão social", v: p.company }, { l: "Nome fantasia", v: p.fantasia }]} />
            </Card>
          </div>
        </div>
        {password && <ChangePasswordModal portal="company" onClose={() => { setPassword(false); state.reload(); }} />}
      </div>
    )}</Loader>
  );
}
