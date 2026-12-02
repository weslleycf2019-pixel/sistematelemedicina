/**
 * Troca de senha do usuário logado (Admin, Empresa e Médico).
 * Aberto pelo item "Trocar senha" do menu do usuário no PortalLayout.
 */
import { useState, type FormEvent } from "react";
import { api, setToken, type Portal } from "../lib/api";
import { useToast } from "../lib/hooks";
import { BTN, Field, fs, INPUT, Modal } from "./ui";

const MIN = 8;

export function ChangePasswordModal({ portal, onClose }: { portal: Portal; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);

  const problem =
    f.next && f.next.length < MIN ? `A nova senha precisa ter pelo menos ${MIN} caracteres.`
    : f.confirm && f.next !== f.confirm ? "A confirmação não confere com a nova senha."
    : null;
  const canSave = !!f.current && f.next.length >= MIN && f.next === f.confirm && !busy;

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSave) return;
    setBusy(true);
    try {
      // A troca encerra as outras sessões; o backend devolve um token novo para esta continuar logada.
      const r = await api(portal).post<{ access_token: string }>("/api/auth/change-password", { current_password: f.current, new_password: f.next });
      setToken(portal, r.access_token);
      toast("Senha alterada com sucesso");
      onClose();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const input = (k: keyof typeof f, autoComplete: string, autoFocus = false) => (
    <input type="password" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}
      className={INPUT} autoComplete={autoComplete} autoFocus={autoFocus} />
  );

  return (
    <Modal title="Trocar senha" onClose={onClose} width={440}
      footer={<><button onClick={onClose} className={BTN.ghost}>Cancelar</button>
        <button onClick={() => save()} disabled={!canSave} className={BTN.primary}>{busy ? "Salvando..." : "Salvar"}</button></>}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Senha atual">{input("current", "current-password", true)}</Field>
        <Field label="Nova senha">{input("next", "new-password")}</Field>
        <Field label="Confirmar nova senha">{input("confirm", "new-password")}</Field>
        <p className={problem ? "text-destructive" : "text-text-muted"} style={fs("xs")}>
          {problem ?? `Mínimo de ${MIN} caracteres.`}
        </p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
