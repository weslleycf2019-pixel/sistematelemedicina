/**
 * Assinatura digital do ASO (certificado ICP-Brasil A1 do médico).
 * Mostra o estado (assinado / sem certificado / pronto para assinar) e pede a
 * senha do certificado, que vai direto para o servidor e não é guardada.
 */
import { useState, type FormEvent } from "react";
import { FileSignature, ShieldCheck, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useApi, useToast } from "../lib/hooks";
import type { Doctor } from "../lib/types";
import { BTN, fs, INPUT, R } from "./ui";

export function SignAso({ asoId, signed, onSigned }: { asoId: number; signed: boolean; onSigned: () => void }) {
  const toast = useToast();
  const profile = useApi<Doctor>("doctor", signed ? null : "/api/doctor/profile");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  if (signed) {
    return (
      <div className={`p-4 bg-success/10 border border-success/20 flex items-start gap-3 text-left ${R}`}>
        <ShieldCheck className="w-5 h-5 text-success flex-shrink-0 mt-0.5" strokeWidth={1.5} />
        <p style={fs("sm")}>ASO <b>assinado digitalmente</b> com certificado ICP-Brasil. O PDF pode ser conferido em validar.iti.gov.br.</p>
      </div>
    );
  }
  if (profile.loading) return null;
  const cert = profile.data?.certificado;
  if (!cert) {
    return (
      <div className={`p-4 bg-warning/10 border border-warning/30 flex items-start gap-3 text-left ${R}`}>
        <ShieldAlert className="w-5 h-5 text-warning flex-shrink-0 mt-0.5" strokeWidth={1.5} />
        <p style={fs("sm")}>
          Este ASO está <b>sem assinatura digital</b>. Para assinar, cadastre seu certificado A1 em{" "}
          <Link to="/doctor/profile" className="text-primary underline">Perfil → Certificado digital</Link> e volte a esta consulta.
        </p>
      </div>
    );
  }

  const sign = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("doctor").post(`/api/doctor/asos/${asoId}/sign`, { password });
      setPassword("");
      toast("ASO assinado digitalmente");
      onSigned();
    } catch (err) { toast((err as Error).message, "error"); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={sign} className={`p-4 border border-border text-left ${R}`}>
      <div className="flex items-center gap-2 mb-1"><FileSignature className="w-4 h-4 text-primary" strokeWidth={1.5} /><b style={fs("sm")}>Assinar digitalmente</b></div>
      <p className="text-text-muted mb-3" style={fs("xs")}>Certificado: {cert.subject} · válido até {cert.valid_until}</p>
      <div className="flex gap-2">
        <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className={INPUT}
          placeholder="Senha do certificado" autoComplete="off" />
        <button type="submit" disabled={busy || !password} className={`${BTN.primary} whitespace-nowrap`}>{busy ? "Assinando..." : "Assinar"}</button>
      </div>
      <p className="text-text-muted mt-2" style={fs("xs")}>A senha é usada só nesta assinatura e não fica gravada.</p>
    </form>
  );
}
