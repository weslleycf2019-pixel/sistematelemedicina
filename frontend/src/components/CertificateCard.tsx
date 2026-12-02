/**
 * Perfil do médico → Certificado digital A1 (.pfx/.p12) usado para assinar o ASO.
 * A senha só confere o arquivo no envio e não é guardada.
 */
import { useState, type FormEvent } from "react";
import { FileKey, ShieldCheck, Trash2, Upload } from "lucide-react";
import { request } from "../lib/api";
import { useToast } from "../lib/hooks";
import type { Doctor } from "../lib/types";
import { BTN, Card, ConfirmModal, Field, fs, INPUT, R } from "./ui";

export function CertificateCard({ cert, onChanged }: { cert: Doctor["certificado"]; onChanged: () => void }) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [replacing, setReplacing] = useState(false);

  const upload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("password", password);
      await request("POST", "/api/doctor/certificate", { portal: "doctor", form });
      toast("Certificado cadastrado");
      setFile(null);
      setPassword("");
      setReplacing(false);
      onChanged();
    } catch (err) { toast((err as Error).message, "error"); } finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await request("DELETE", "/api/doctor/certificate", { portal: "doctor" });
      toast("Certificado removido");
      setRemoving(false);
      onChanged();
    } catch (err) { toast((err as Error).message, "error"); } finally { setBusy(false); }
  };

  return (
    <Card className="p-6">
      <h3 className="mb-1 flex items-center gap-2"><FileKey className="w-5 h-5 text-text-muted" strokeWidth={1.5} />Certificado digital (assinatura do ASO)</h3>
      <p className="text-text-muted mb-4" style={fs("xs")}>Certificado ICP-Brasil do tipo A1 (arquivo .pfx ou .p12). A senha confere o arquivo e não fica gravada; você a digita a cada assinatura.</p>
      {cert && !replacing ? (
        <div className={`p-4 bg-success/10 border border-success/20 flex items-start justify-between gap-3 ${R}`}>
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-success flex-shrink-0 mt-0.5" strokeWidth={1.5} />
            <div><p style={fs("sm", "medium")}>{cert.subject}</p><p className="text-text-muted" style={fs("xs")}>Válido até {cert.valid_until}</p></div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setReplacing(true)} className={BTN.secondary}>Trocar</button>
            <button onClick={() => setRemoving(true)} className={BTN.ghost} title="Remover"><Trash2 className="w-4 h-4" strokeWidth={1.5} /></button>
          </div>
        </div>
      ) : (
        <form onSubmit={upload} className="space-y-3">
          <Field label="Arquivo do certificado (.pfx / .p12)">
            <input type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className={`${INPUT} pt-1.5`} />
          </Field>
          <Field label="Senha do certificado">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={INPUT} autoComplete="off" />
          </Field>
          <div className="flex gap-2">
            <button type="submit" disabled={busy || !file || !password} className={BTN.primary}><Upload className="w-4 h-4" strokeWidth={1.5} />{busy ? "Enviando..." : "Cadastrar certificado"}</button>
            {replacing && <button type="button" onClick={() => setReplacing(false)} className={BTN.ghost}>Cancelar</button>}
          </div>
        </form>
      )}
      {removing && (
        <ConfirmModal title="Remover certificado" icon={<Trash2 className="w-6 h-6" strokeWidth={1.5} />} busy={busy} confirmLabel="Remover"
          message="Os ASOs já assinados continuam válidos. Novos ASOs ficarão sem assinatura até você cadastrar outro certificado."
          onConfirm={remove} onClose={() => setRemoving(false)} />
      )}
    </Card>
  );
}
