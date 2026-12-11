import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { BTN, INPUT } from "../../components/ui";
import { api, ApiError } from "../../lib/api";
import { useToast } from "../../lib/hooks";
import { UFS, type Company } from "../../lib/types";
import { CompanyDialog } from "./CompanyControls";

const EMPTY = {
  razao: "", fantasia: "", cnpj: "", cnae: "", risco: 1, endereco: "",
  cidade: "", estado: "SP", telefone: "", email: "", gestor_nome: "", gestor_email: "",
};
type Form = typeof EMPTY;
type TextField = keyof Omit<Form, "risco" | "estado">;
type FieldErrors = Partial<Record<TextField, string>>;

const CNPJ_FORMAT = /^(?:[A-Z0-9]{12}\d{2}|[A-Z0-9]{2}\.[A-Z0-9]{3}\.[A-Z0-9]{3}\/[A-Z0-9]{4}-\d{2})$/i;
const CNAE_FORMAT = /^(?:\d{7}|\d{2}\.?\d{2}-\d\/\d{2})$/;
const compactCnpj = (value: string) => value.trim().toUpperCase().replace(/[./-]/g, "");

export function isCompanyEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

// Receita Federal: converte cada caractere por ASCII - 48 e aplica módulo 11.
function checkDigit(base: string): number {
  const sum = [...base].reduce((total, char, index) =>
    total + (char.charCodeAt(0) - 48) * (2 + (base.length - 1 - index) % 8), 0);
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

function isValidCnpj(value: string): boolean {
  if (!CNPJ_FORMAT.test(value.trim())) return false;
  const cnpj = compactCnpj(value);
  if (/^(\d)\1{13}$/.test(cnpj)) return false;
  const base = cnpj.slice(0, 12);
  const first = checkDigit(base);
  return cnpj.slice(12) === `${first}${checkDigit(base + first)}`;
}

function isValidPhone(value: string): boolean {
  const number = value.replace(/[\s().-]/g, "");
  if (!/^[+\d\s().-]+$/.test(value)) return false;
  return /^(?:\d{10,11}|55\d{10,11}|\+[1-9]\d{7,14})$/.test(number);
}

function validate(form: Form, initial?: Company): FieldErrors {
  const errors: FieldErrors = {};
  if (form.razao.trim().length < 2) errors.razao = "Informe a razão social com pelo menos 2 caracteres.";
  if (form.cnpj !== initial?.cnpj && !isValidCnpj(form.cnpj)) {
    errors.cnpj = form.cnpj.trim() ? "Informe um CNPJ válido e confira os dígitos verificadores." : "Informe o CNPJ.";
  }
  const cnae = form.cnae.trim();
  if (cnae && form.cnae !== initial?.cnae && !CNAE_FORMAT.test(cnae)) {
    errors.cnae = "Informe um CNAE no formato 6201-5/01 ou com 7 dígitos.";
  }
  if (form.telefone.trim() && !isValidPhone(form.telefone.trim())) {
    errors.telefone = "Informe um telefone com DDD ou inclua + e o código do país.";
  }
  if (form.email.trim() && !isCompanyEmail(form.email)) errors.email = "Informe um e-mail válido.";
  if (form.gestor_nome.trim() && form.gestor_nome.trim().length < 2) errors.gestor_nome = "Informe um nome com pelo menos 2 caracteres.";
  if (form.gestor_email.trim() && !isCompanyEmail(form.gestor_email)) errors.gestor_email = "Informe um e-mail válido.";
  if (form.gestor_nome.trim() && !form.gestor_email.trim()) errors.gestor_email = "Informe o e-mail para cadastrar o gestor.";
  return errors;
}

function initialValues(company?: Company): Form {
  if (!company) return EMPTY;
  const optional = (value: string) => value === "—" ? "" : value;
  const { razao, fantasia, cnpj, cnae, risco, endereco, cidade, estado, telefone, email } = company;
  return {
    ...EMPTY, razao, fantasia, cnpj, risco, cidade, estado,
    cnae: optional(cnae), endereco: optional(endereco), telefone: optional(telefone), email: optional(email),
  };
}

function payload(form: Form, initial?: Company): Form {
  const { razao, fantasia, cnpj, cnae, endereco, cidade, telefone, email, gestor_nome, gestor_email } = form;
  const compact = compactCnpj(cnpj);
  return {
    ...form,
    razao: razao.trim(),
    fantasia: fantasia.trim(),
    cnpj: initial && (cnpj === initial.cnpj || compact === compactCnpj(initial.cnpj))
      ? initial.cnpj
      : compact.replace(/^(..)(...)(...)(....)(..)$/, "$1.$2.$3/$4-$5"),
    cnae: cnae === initial?.cnae ? cnae : cnae.trim(),
    endereco: endereco.trim(),
    cidade: cidade.trim(),
    telefone: telefone.trim(),
    email: email.trim(),
    gestor_nome: gestor_nome.trim(),
    gestor_email: gestor_email.trim(),
  };
}

export function companyErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  switch (error.status) {
    case 401:
    case 403: return "Sua sessão não tem permissão para concluir esta ação.";
    case 404: return "A empresa não foi encontrada.";
    case 409: return "Há um conflito com um cadastro existente.";
    case 422: return "A API recusou os dados informados. Revise o formulário e tente novamente.";
    default: return fallback;
  }
}

type Props = { initial?: Company; onClose: () => void; onSaved: (company: Company) => void };

export function CompanyForm({ initial, onClose, onSaved }: Props) {
  const toast = useToast();
  const formId = useId();
  const formElement = useRef<HTMLFormElement>(null);
  const fieldToFocus = useRef("");
  const submitting = useRef(false);
  const [form, setForm] = useState(() => initialValues(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    if (!busy && fieldToFocus.current) {
      const control = formElement.current?.elements.namedItem(fieldToFocus.current);
      if (control instanceof HTMLElement) control.focus();
      fieldToFocus.current = "";
    }
  }, [busy, errors]);

  function set<K extends keyof Form>(field: K, value: Form[K]) {
    setForm((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    setSubmitError("");
  }

  function showErrors(nextErrors: FieldErrors) {
    fieldToFocus.current = Object.keys(nextErrors)[0];
    setErrors(nextErrors);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setSubmitError("");
    const nextErrors = validate(form, initial);
    if (Object.keys(nextErrors).length) {
      showErrors(nextErrors);
      return;
    }

    submitting.current = true;
    setBusy(true);
    try {
      const data = payload(form, initial);
      const saved = initial
        ? await api("admin").put<Company>(`/api/admin/companies/${initial.id}`, data)
        : await api("admin").post<Company & { email_sent?: boolean }>("/api/admin/companies", data);
      if (!saved || typeof saved.id !== "number") throw new Error("Resposta de cadastro inválida");
      if (initial) {
        toast("Empresa salva com sucesso");
      } else if (data.gestor_email) {
        const sent = "email_sent" in saved && saved.email_sent === true;
        toast(sent ? "Empresa cadastrada. Convite enviado por e-mail." : "Empresa cadastrada. O envio do convite não foi confirmado.");
      } else {
        toast("Empresa cadastrada");
      }
      onSaved(saved);
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.message.startsWith("CNPJ")) {
        showErrors({ cnpj: "Este CNPJ já está cadastrado." });
      } else if (error instanceof ApiError && error.status === 409 && error.message.startsWith("Já existe um usuário") && !initial && form.gestor_email.trim()) {
        showErrors({ gestor_email: "Já existe uma conta com este e-mail." });
      } else if (error instanceof ApiError && error.status === 502 && !initial && form.gestor_email.trim()) {
        setSubmitError("Não foi possível processar o convite. Tente novamente.");
      } else {
        setSubmitError(companyErrorMessage(error, "Não foi possível salvar a empresa. Tente novamente."));
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function input(field: TextField, label: string, options: {
    type?: "text" | "email" | "tel"; hint?: string; autoComplete?: string; required?: boolean; maxLength?: number;
  } = {}) {
    const id = `${formId}-${field}`;
    return (
      <div className="min-w-0">
        <label htmlFor={id} className="mb-1 block text-sm text-secondary-foreground">
          {label}{options.required && <span aria-hidden="true"> *</span>}
        </label>
        <input
          id={id}
          name={field}
          type={options.type ?? "text"}
          required={options.required}
          autoComplete={options.autoComplete}
          maxLength={options.maxLength}
          value={form[field]}
          onChange={(event) => set(field, event.target.value)}
          data-initial-focus={field === "razao" ? "" : undefined}
          aria-invalid={errors[field] ? true : undefined}
          aria-describedby={errors[field] ? `${id}-error` : options.hint ? `${id}-hint` : undefined}
          className={`${INPUT} ${errors[field] ? "border-destructive" : ""}`}
        />
        {errors[field]
          ? <p id={`${id}-error`} className="mt-1 text-sm text-destructive">{errors[field]}</p>
          : options.hint && <p id={`${id}-hint`} className="mt-1 text-xs text-text-secondary">{options.hint}</p>}
      </div>
    );
  }

  return (
    <CompanyDialog
      title={initial ? "Editar Empresa" : "Cadastrar Empresa"}
      onClose={onClose}
      busy={busy}
      wide
      footer={<>
        <button type="button" onClick={onClose} disabled={busy} className={BTN.ghost}>Cancelar</button>
        <button type="submit" form={formId} disabled={busy} className={BTN.primary}>
          {busy ? "Salvando…" : initial ? "Salvar alterações" : "Cadastrar empresa"}
        </button>
      </>}
    >
      <form id={formId} ref={formElement} noValidate onSubmit={save} className="space-y-5" aria-busy={busy}>
        {submitError && <p role="alert" className="rounded border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{submitError}</p>}
        <fieldset disabled={busy} className="min-w-0">
          <legend className="mb-3 font-semibold">Identificação da empresa</legend>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {input("razao", "Razão social", { required: true, autoComplete: "organization" })}
            {input("fantasia", "Nome fantasia")}
            {input("cnpj", "CNPJ", {
              required: true, maxLength: 20,
              hint: initial && !isValidCnpj(initial.cnpj)
                ? "O CNPJ já cadastrado será mantido se este campo não for alterado."
                : "Aceita CNPJ numérico ou alfanumérico, com ou sem máscara.",
            })}
            <div className="grid grid-cols-2 gap-3">
              {input("cnae", "CNAE")}
              <div>
                <label htmlFor={`${formId}-risco`} className="mb-1 block text-sm text-secondary-foreground">Grau de risco</label>
                <select id={`${formId}-risco`} value={form.risco} onChange={(event) => set("risco", Number(event.target.value))} className={INPUT}>
                  {[1, 2, 3, 4].map((risk) => <option key={risk}>{risk}</option>)}
                </select>
              </div>
            </div>
          </div>
        </fieldset>
        <fieldset disabled={busy} className="min-w-0 border-t border-border pt-3">
          <legend className="pr-2 font-semibold">Localização e contato</legend>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            <div className="sm:col-span-2">{input("endereco", "Endereço", { autoComplete: "street-address" })}</div>
            {input("cidade", "Cidade", { autoComplete: "address-level2" })}
            <div>
              <label htmlFor={`${formId}-estado`} className="mb-1 block text-sm text-secondary-foreground">Estado</label>
              <select id={`${formId}-estado`} value={form.estado} onChange={(event) => set("estado", event.target.value)} className={INPUT}>
                <option value="">Não informado</option>
                {UFS.map((uf) => <option key={uf}>{uf}</option>)}
              </select>
            </div>
            {input("telefone", "Telefone", { type: "tel", autoComplete: "tel" })}
            {input("email", "E-mail da empresa", { type: "email", maxLength: 255, autoComplete: "email" })}
          </div>
        </fieldset>
        {!initial && (
          <fieldset disabled={busy} className="min-w-0 border-t border-border pt-3">
            <legend className="pr-2 font-semibold">Primeiro gestor de RH</legend>
            <p className="mb-3 text-sm text-text-secondary">Opcional. Informe um e-mail para cadastrar o gestor e solicitar o convite.</p>
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              {input("gestor_nome", "Nome do gestor", { maxLength: 160, autoComplete: "section-gestor name" })}
              {input("gestor_email", "E-mail do gestor", { type: "email", maxLength: 255, autoComplete: "section-gestor email" })}
            </div>
          </fieldset>
        )}
      </form>
    </CompanyDialog>
  );
}
