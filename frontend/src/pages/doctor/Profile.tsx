import { useState } from "react";
import { Building2, CircleCheckBig, Clock, Mail, MapPin, Phone, Save, Shield, Stethoscope } from "lucide-react";
import { CertificateCard } from "../../components/CertificateCard";
import { Badge, BTN, Card, Field, fs, INPUT, initials, Loader, RC, TEXTAREA } from "../../components/ui";
import { api } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import type { Doctor } from "../../lib/types";

type Profile = Doctor & { asos: number; desde_longo: string; companies: { name: string; func: number; since: string }[] };

export function Profile() {
  const toast = useToast();
  const state = useApi<Profile>("doctor", "/api/doctor/profile");
  const [edit, setEdit] = useState(false);
  const [saved, setSaved] = useState(false);
  const [f, setF] = useState({ name: "", email: "", telefone: "", cidade: "", bio: "" });

  const startEdit = (p: Profile) => {
    setF({ name: p.name, email: p.email, telefone: p.telefone === "—" ? "" : p.telefone, cidade: p.cidade === "—" ? "" : p.cidade, bio: p.bio });
    setEdit(true);
  };
  const save = async () => {
    try {
      state.setData(await api("doctor").put<Profile>("/api/doctor/profile", f));
      setEdit(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) { toast((e as Error).message, "error"); }
  };

  return (
    <Loader state={state}>{(p) => (
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-3">
          <div><h1 style={fs("display", "bold")}>Meu Perfil</h1><p className="text-text-secondary" style={fs("sm")}>Informações profissionais e configurações</p></div>
          <div className="flex items-center gap-3">
            {saved && <span className="flex items-center gap-1.5 text-success" style={fs("sm")}><CircleCheckBig className="w-4 h-4" /> Salvo com sucesso</span>}
            {edit ? (<>
              <button onClick={() => setEdit(false)} className={BTN.secondary}>Cancelar</button>
              <button onClick={save} className={BTN.primary}><Save className="w-4 h-4" /> Salvar</button>
            </>) : <button onClick={() => startEdit(p)} className={BTN.outline}>Editar Perfil</button>}
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-5">
            <Card className="p-6 text-center">
              <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center mx-auto mb-4"><span style={{ ...fs("h1", "semibold"), color: "var(--primary-foreground)" }}>{initials(p.name)}</span></div>
              <h3>{p.name}</h3>
              <p className="text-text-secondary mt-0.5" style={fs("sm")}>{p.crm}</p>
              <div className="mt-2 flex justify-center"><Badge variant={p.status === "Ativo" ? "success" : "gray"} dot>{p.status}</Badge></div>
              <div className="flex items-center justify-center gap-1 mt-3 text-text-muted" style={fs("xs")}><Stethoscope className="w-3.5 h-3.5" />{p.esp}</div>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3">Estatísticas</h3>
              <div className="grid grid-cols-2 gap-3">
                {[{ l: "Consultas", v: p.consultas }, { l: "ASOs", v: p.asos }, { l: "Empresas", v: p.companies.length }, { l: "Desde", v: p.desde }].map((s) => (
                  <div key={s.l} className={`text-center p-3 bg-surface-hover ${RC}`}><p style={fs("h2", "bold")}>{s.v}</p><p className="text-text-muted" style={fs("xs")}>{s.l}</p></div>
                ))}
              </div>
            </Card>
          </div>
          <div className="lg:col-span-2 space-y-5">
            <Card className="p-6">
              <h3 className="mb-4">Informações de Contato</h3>
              {edit ? (
                <div className="space-y-4">
                  <Field label="Nome Completo"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={INPUT} /></Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Email"><input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={INPUT} /></Field>
                    <Field label="Telefone"><input value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} className={INPUT} /></Field>
                  </div>
                  <Field label="Cidade / Estado"><input value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} className={INPUT} /></Field>
                  <Field label="Sobre / Biografia"><textarea value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} className={TEXTAREA} style={{ minHeight: 80 }} /></Field>
                </div>
              ) : (
                <div className="space-y-3">
                  {[{ icon: Mail, l: "Email", v: p.email }, { icon: Phone, l: "Telefone", v: p.telefone }, { icon: MapPin, l: "Localização", v: p.cidade }, { icon: Clock, l: "Na plataforma desde", v: p.desde_longo }].map((r) => (
                    <div key={r.l} className="flex items-center gap-3 py-2 border-b border-border last:border-0">
                      <div className="w-8 h-8 rounded-full bg-surface-hover flex items-center justify-center flex-shrink-0"><r.icon className="w-4 h-4 text-text-muted" strokeWidth={1.5} /></div>
                      <div><p className="text-text-muted" style={fs("xs")}>{r.l}</p><p style={fs("sm", "medium")}>{r.v}</p></div>
                    </div>
                  ))}
                  <div className="pt-3"><p className="text-text-muted mb-1" style={fs("xs")}>Sobre</p><p className="text-text-secondary" style={fs("sm")}>{p.bio || "—"}</p></div>
                </div>
              )}
            </Card>
            <CertificateCard cert={p.certificado} onChanged={state.reload} />
            <Card className="p-6">
              <h3 className="mb-4 flex items-center gap-2"><Building2 className="w-5 h-5 text-text-muted" strokeWidth={1.5} />Empresas Vinculadas</h3>
              {p.companies.map((c) => (
                <div key={c.name} className="flex items-center justify-between py-2.5 border-b border-border last:border-0">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-primary-subtle flex items-center justify-center"><Building2 className="w-4 h-4 text-primary" strokeWidth={1.5} /></div>
                    <div><p style={fs("sm", "medium")}>{c.name}</p><p className="text-text-muted" style={fs("xs")}>{c.func} funcionários</p></div>
                  </div>
                  <span className="text-text-muted" style={fs("xs")}>Desde {c.since}</span>
                </div>
              ))}
            </Card>
            <Card className="p-6">
              <h3 className="mb-4 flex items-center gap-2"><Shield className="w-5 h-5 text-text-muted" strokeWidth={1.5} />Certificações e Títulos</h3>
              {p.certificacoes.length === 0 && <p className="text-text-muted" style={fs("sm")}>Nenhuma certificação cadastrada</p>}
              {p.certificacoes.map((c) => (
                <div key={c.name} className="flex items-center justify-between py-2.5 border-b border-border last:border-0">
                  <div><p style={fs("sm", "medium")}>{c.name}</p><p className="text-text-muted" style={fs("xs")}>{c.issuer}</p></div>
                  <div className="text-right"><p className="text-text-muted" style={fs("xs")}>Validade</p><p style={fs("sm", "medium")}>{c.expiry}</p></div>
                </div>
              ))}
            </Card>
          </div>
        </div>
      </div>
    )}</Loader>
  );
}
