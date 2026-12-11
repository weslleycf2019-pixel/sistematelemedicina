import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { BTN, ErrorBox, INPUT, Spinner } from "../../components/ui";
import { api, ApiError } from "../../lib/api";
import { useApi, useToast } from "../../lib/hooks";
import { CompanyDialog } from "./CompanyControls";
import { companyErrorMessage, isCompanyEmail } from "./CompanyForm";

type DoctorOption = { id: number; name: string; crm: string };
export type LinkedDoctor = DoctorOption & { esp: string; coord: boolean; desde: string };
export type PortalUser = { id: number; name: string; email: string; role: string; acesso: string; active: boolean };
export type UserAction = { kind: "invite" } | { kind: "role" | "email" | "resend" | "access"; user: PortalUser };

type DialogActions = { onClose: () => void; onSaved: () => void };

function useCompanyAction({ onClose, onSaved }: DialogActions) {
  const toast = useToast();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  async function run(operation: () => Promise<string>, onError: (error: unknown) => void) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const message = await operation();
      toast(message);
      onClose();
      onSaved();
    } catch (error) {
      onError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return { busy, run };
}

export function LinkCompanyDoctor({ companyId, doctors, onClose, onSaved }: DialogActions & {
  companyId: number;
  doctors: LinkedDoctor[];
}) {
  const formId = useId();
  const options = useApi<DoctorOption[]>("admin", "/api/admin/doctors-options");
  const { busy, run } = useCompanyAction({ onClose, onSaved });
  const [doctorId, setDoctorId] = useState(0);
  const [coordinator, setCoordinator] = useState(false);
  const [error, setError] = useState("");
  const available = (options.data ?? []).filter((option) => !doctors.some((doctor) => doctor.id === option.id));
  const currentCoordinator = doctors.find((doctor) => doctor.coord);
  const canLink = available.some((doctor) => doctor.id === doctorId) && !options.loading && !options.error;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canLink) return;
    setError("");
    void run(async () => {
      const result = await api("admin").post<{ ok: boolean }>(`/api/admin/companies/${companyId}/doctors`, {
        doctor_id: doctorId, coordenador: coordinator,
      });
      if (result?.ok !== true) throw new Error("Vínculo não confirmado");
      return "Médico vinculado";
    }, (failure) => {
      setError(failure instanceof ApiError && failure.status === 409
        ? "Este médico já está vinculado à empresa. Atualize a ficha antes de tentar novamente."
        : companyErrorMessage(failure, "Não foi possível vincular o médico. Tente novamente."));
    });
  }

  return (
    <CompanyDialog title="Vincular médico" busy={busy} onClose={onClose} footer={<>
      <button type="button" data-initial-focus disabled={busy} onClick={onClose} className={BTN.ghost}>Cancelar</button>
      <button type="submit" form={formId} disabled={busy || !canLink} className={BTN.primary}>
        {busy ? "Vinculando…" : "Vincular médico"}
      </button>
    </>}>
      <form id={formId} onSubmit={submit} aria-busy={busy}>
        {options.loading ? (
          <div role="status" className="flex items-center gap-3 text-sm"><Spinner /> Carregando médicos disponíveis…</div>
        ) : options.error ? (
          <ErrorBox message="Não foi possível carregar os médicos disponíveis." onRetry={options.reload} />
        ) : !available.length ? (
          <p className="text-sm text-text-secondary">Nenhum médico ativo disponível para vínculo com esta empresa.</p>
        ) : (
          <fieldset disabled={busy} className="space-y-4">
            <div>
              <label htmlFor={`${formId}-doctor`} className="mb-1 block text-sm">Médico</label>
              <select id={`${formId}-doctor`} value={doctorId} onChange={(event) => { setDoctorId(Number(event.target.value)); setError(""); }} className={INPUT}>
                <option value={0}>Selecione um médico</option>
                {available.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name} · {doctor.crm}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={coordinator} aria-describedby={`${formId}-coord`}
                onChange={(event) => setCoordinator(event.target.checked)} className="h-4 w-4 accent-primary" />
              Designar como coordenador do PCMSO
            </label>
            <p id={`${formId}-coord`} className="text-sm text-text-secondary">
              {currentCoordinator
                ? <>Ao marcar esta opção, <strong>{currentCoordinator.name}</strong> deixa a coordenação e mantém o vínculo com a empresa.</>
                : "A empresa pode ter um coordenador do PCMSO por vez."}
            </p>
          </fieldset>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      </form>
    </CompanyDialog>
  );
}

const ROLES = ["Admin", "Operador", "Visualizador"];
const LAST_ADMIN = "A empresa precisa manter pelo menos um administrador ativo. Ative ou promova outro administrador primeiro.";
type FieldName = "name" | "email" | "role";
type FieldErrors = Partial<Record<FieldName, string>>;
type ActionResult = { ok: boolean; email_sent?: boolean };

export function CompanyUserDialog({ companyId, action, lastAdmin, onClose, onSaved }: DialogActions & {
  companyId: number;
  action: UserAction;
  lastAdmin: boolean;
}) {
  const formId = useId();
  const form = useRef<HTMLFormElement>(null);
  const fieldToFocus = useRef<FieldName>();
  const user = action.kind === "invite" ? undefined : action.user;
  const [name, setName] = useState("");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState(user?.role ?? "Operador");
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const { busy, run } = useCompanyAction({ onClose, onSaved });
  const emailValue = email.trim().toLowerCase();
  const noChange = (action.kind === "role" && role === user?.role) ||
    (action.kind === "email" && emailValue === user?.email.trim().toLowerCase());
  const blocked = lastAdmin && (action.kind === "access" || (action.kind === "role" && role !== "Admin"));
  const title = {
    invite: "Convidar usuário", role: "Alterar perfil", email: "Alterar e-mail de login", resend: "Reenviar convite",
    access: user?.active ? "Remover acesso" : "Devolver acesso",
  }[action.kind];

  useLayoutEffect(() => {
    if (!busy && fieldToFocus.current) {
      const input = form.current?.elements.namedItem(fieldToFocus.current);
      if (input instanceof HTMLElement) input.focus();
      fieldToFocus.current = undefined;
    }
  }, [busy, fields]);

  function clearField(field: FieldName) {
    setFields((previous) => ({ ...previous, [field]: undefined }));
    setError("");
  }

  function showFieldErrors(errors: FieldErrors) {
    fieldToFocus.current = Object.keys(errors)[0] as FieldName | undefined;
    setFields(errors);
  }

  async function save() {
    const client = api("admin");
    if (action.kind === "invite") {
      const { ok, email_sent } = await client.post<ActionResult>(`/api/admin/companies/${companyId}/users`, {
        name: name.trim(), email: emailValue, company_role: role,
      });
      if (ok !== true) throw new Error("Cadastro não confirmado");
      return email_sent === true ? "Usuário cadastrado. Envio do convite confirmado." : "Usuário cadastrado. O envio do convite não foi confirmado.";
    }
    const path = `/api/admin/users/${action.user.id}`;
    switch (action.kind) {
      case "resend": {
        const { ok, email_sent } = await client.post<ActionResult>(`${path}/resend-invite`);
        if (ok !== true) throw new Error("Reenvio não confirmado");
        return email_sent === true ? "Envio do novo convite confirmado." : "Nova credencial gerada. O envio do convite não foi confirmado.";
      }
      case "email": {
        const result = await client.put<{ ok: boolean; email: string }>(`${path}/email`, { email: emailValue });
        if (result?.ok !== true || result.email !== emailValue) throw new Error("E-mail não confirmado");
        return "E-mail de login alterado";
      }
      case "role": {
        const result = await client.put<{ ok: boolean; role: string }>(`${path}/company-role`, { company_role: role });
        if (result?.ok !== true || result.role !== role) throw new Error("Perfil não confirmado");
        return "Perfil alterado";
      }
      case "access": {
        const active = !action.user.active;
        const result = await client.patch<{ ok: boolean; active: boolean }>(`${path}/status`, { active });
        if (result?.ok !== true || result.active !== active) throw new Error("Estado de acesso não confirmado");
        return active ? "Acesso devolvido" : "Acesso removido";
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (noChange || blocked) return;
    setError("");
    const errors: FieldErrors = {};
    if (action.kind === "invite" && name.trim().length < 2) errors.name = "Informe um nome com pelo menos 2 caracteres.";
    if ((action.kind === "invite" || action.kind === "email") && !isCompanyEmail(emailValue)) errors.email = "Informe um e-mail válido.";
    if ((action.kind === "invite" || action.kind === "role") && !ROLES.includes(role)) errors.role = "Selecione um perfil válido.";
    showFieldErrors(errors);
    if (Object.keys(errors).length) return;
    void run(save, (failure) => {
      if (failure instanceof ApiError && failure.status === 409) {
        if (action.kind === "invite" || action.kind === "email") {
          showFieldErrors({ email: "Já existe uma conta com este e-mail." });
        } else if (action.kind === "role" || action.kind === "access") {
          setError(LAST_ADMIN);
        } else {
          setError("Não foi possível reenviar o convite. Tente novamente.");
        }
      } else {
        setError(companyErrorMessage(failure, "Não foi possível concluir a ação. Tente novamente."));
      }
    });
  }

  function fieldState(field: FieldName) {
    return {
      id: `${formId}-${field}`, name: field, "aria-invalid": fields[field] ? true : undefined,
      "aria-describedby": fields[field] ? `${formId}-${field}-error` : undefined,
      className: `${INPUT} ${fields[field] ? "border-destructive" : ""}`,
    };
  }

  function fieldError(field: FieldName) {
    return fields[field] && <p id={`${formId}-${field}-error`} className="mt-1 text-sm text-destructive">{fields[field]}</p>;
  }

  return (
    <CompanyDialog title={title} busy={busy} onClose={onClose} footer={<>
      <button type="button" data-initial-focus={action.kind === "access" || action.kind === "resend" ? "" : undefined}
        disabled={busy} onClick={onClose} className={BTN.ghost}>Cancelar</button>
      <button type="submit" form={formId} disabled={busy || noChange || blocked}
        className={action.kind === "access" && user?.active ? BTN.danger : BTN.primary}>
        {busy ? "Processando…" : action.kind === "role" || action.kind === "email" ? "Salvar alterações" : title}
      </button>
    </>}>
      <form id={formId} ref={form} noValidate onSubmit={submit} className="space-y-4" aria-busy={busy}>
        {user && <p className="break-words text-sm text-text-secondary"><strong className="text-foreground">{user.name}</strong> · {user.email}</p>}
        <fieldset disabled={busy} className="space-y-4">
          {action.kind === "invite" && <div>
            <label htmlFor={`${formId}-name`} className="mb-1 block text-sm">Nome</label>
            <input {...fieldState("name")} value={name} data-initial-focus="" required autoComplete="name" maxLength={160}
              onChange={(event) => { setName(event.target.value); clearField("name"); }} />
            {fieldError("name")}
          </div>}
          {(action.kind === "invite" || action.kind === "email") && <div>
            <label htmlFor={`${formId}-email`} className="mb-1 block text-sm">{action.kind === "invite" ? "E-mail" : "Novo e-mail"}</label>
            <input {...fieldState("email")} type="email" value={email} data-initial-focus={action.kind === "email" ? "" : undefined}
              required autoComplete="email" maxLength={255} onChange={(event) => { setEmail(event.target.value); clearField("email"); }} />
            {fieldError("email")}
          </div>}
          {(action.kind === "invite" || action.kind === "role") && <div>
            <label htmlFor={`${formId}-role`} className="mb-1 block text-sm">Perfil</label>
            <select {...fieldState("role")} value={role} data-initial-focus={action.kind === "role" ? "" : undefined}
              onChange={(event) => { setRole(event.target.value); clearField("role"); }}>
              {ROLES.map((option) => <option key={option}>{option}</option>)}
            </select>
            {fieldError("role")}
          </div>}
        </fieldset>
        {action.kind === "email" && <p className="text-sm text-text-secondary">A senha permanece a mesma. Avise a pessoa de que o login mudou.</p>}
        {action.kind === "resend" && <p className="text-sm text-text-secondary">O reenvio gera uma nova credencial provisória e substitui a senha atual.</p>}
        {action.kind === "access" && <p className="text-sm text-text-secondary">{user?.active
          ? "O usuário ficará sem acesso ao portal. O cadastro e o histórico serão preservados."
          : "O usuário voltará à condição de ativo no portal. O cadastro e a senha serão mantidos."}</p>}
        {blocked && <p className="text-sm text-warning">{LAST_ADMIN}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    </CompanyDialog>
  );
}
