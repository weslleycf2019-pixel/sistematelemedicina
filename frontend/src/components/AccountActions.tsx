/**
 * Ações de acesso de um usuário (admin, RH ou médico), usadas pelo Painel Administrativo:
 *  - Reenviar convite: gera nova senha provisória e envia por e-mail (quem perdeu a senha).
 *  - Alterar e-mail de login.
 *
 * Uso: const acc = useAccountActions(reload);  ...  <RowMenu items={[...outros, ...acc.items(user)]} />  ...  {acc.modals}
 */
import { useState } from "react";
import { AtSign, KeyRound } from "lucide-react";
import { api, inviteMessage } from "../lib/api";
import { useToast } from "../lib/hooks";
import { BTN, ConfirmModal, Field, fs, INPUT, Modal, type MenuItem } from "./ui";

type Account = { id: number; name: string; email: string };

export function useAccountActions(onChanged: () => void) {
  const toast = useToast();
  const [resending, setResending] = useState<Account | null>(null);
  const [editing, setEditing] = useState<Account | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const resend = async () => {
    if (!resending) return;
    setBusy(true);
    try {
      const r = await api("admin").post<{ email_sent?: boolean; temp_password?: string }>(`/api/admin/users/${resending.id}/resend-invite`);
      toast(inviteMessage("Nova senha provisória gerada.", r));
      setResending(null);
      onChanged();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  const saveEmail = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await api("admin").put(`/api/admin/users/${editing.id}/email`, { email });
      toast("E-mail de login alterado");
      setEditing(null);
      onChanged();
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  const items = (a: Account): MenuItem[] => [
    { icon: KeyRound, label: "Reenviar convite", action: () => setResending(a) },
    { icon: AtSign, label: "Alterar e-mail de login", action: () => { setEmail(a.email); setEditing(a); } },
  ];

  const modals = (
    <>
      {resending && (
        <ConfirmModal title="Reenviar convite" danger={false} busy={busy} confirmLabel="Gerar e enviar"
          icon={<KeyRound className="w-6 h-6" strokeWidth={1.5} />}
          message={<>Uma nova senha provisória será enviada para <strong className="text-foreground">{resending.email}</strong>.</>}
          warning="A senha atual de quem recebe deixa de funcionar e as sessões abertas dessa pessoa são encerradas."
          onConfirm={resend} onClose={() => setResending(null)} />
      )}
      {editing && (
        <Modal title="Alterar e-mail de login" subtitle={editing.name} onClose={() => setEditing(null)} width={440}
          footer={<><button onClick={() => setEditing(null)} className={BTN.ghost}>Cancelar</button>
            <button onClick={saveEmail} disabled={busy || !email.trim() || email.trim().toLowerCase() === editing.email} className={BTN.primary}>Salvar</button></>}>
          <Field label="Novo e-mail"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} autoFocus /></Field>
          <p className="text-text-muted mt-2" style={fs("xs")}>A senha continua a mesma. Avise a pessoa de que o login mudou.</p>
        </Modal>
      )}
    </>
  );

  return { items, modals };
}
