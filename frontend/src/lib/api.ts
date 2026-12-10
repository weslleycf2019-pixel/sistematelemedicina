/**
 * Cliente HTTP da API.
 *
 * Cada portal (admin, company, doctor, employee) guarda o seu próprio token
 * no localStorage — assim dá para estar logado como admin e médico em abas
 * diferentes do mesmo navegador. O token vai no cabeçalho Authorization.
 */
export type Portal = "admin" | "company" | "doctor" | "employee";

export const LOGIN_PATH: Record<Portal, string> = {
  admin: "/admin/login",
  company: "/company/login",
  doctor: "/doctor/login",
  employee: "/employee",
};

const key = (portal: Portal) => `tc_token_${portal}`;
export const getToken = (portal: Portal) => localStorage.getItem(key(portal));
export const setToken = (portal: Portal, token: string) => localStorage.setItem(key(portal), token);
export const clearToken = (portal: Portal) => localStorage.removeItem(key(portal));

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function errorMessage(data: unknown, status: number): string {
  const detail = (data as { detail?: unknown })?.detail;
  if (typeof detail === "string") return detail;
  // Erros de validação do FastAPI (422) vêm como lista: [{loc, msg}]
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg).replace("Value error, ", "");
  return status >= 500 ? "Erro no servidor. Tente novamente." : "Não foi possível concluir a ação.";
}

export async function request<T = unknown>(
  method: string,
  path: string,
  options: { portal?: Portal; body?: unknown; form?: FormData; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = options.portal ? getToken(options.portal) : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (options.form) body = options.form;
  else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const res = await fetch(path, { method, headers, body, signal: options.signal });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  options.signal?.throwIfAborted();
  if (!res.ok) {
    if (res.status === 401 && options.portal) {
      clearToken(options.portal);
      if (!location.pathname.startsWith(LOGIN_PATH[options.portal])) location.href = LOGIN_PATH[options.portal];
    }
    throw new ApiError(res.status, errorMessage(data, res.status));
  }
  return data as T;
}

/** Atalhos: api("admin").get("/api/admin/dashboard") */
export const api = (portal?: Portal) => ({
  get: <T,>(path: string, signal?: AbortSignal) => request<T>("GET", path, { portal, signal }),
  post: <T,>(path: string, body?: unknown) => request<T>("POST", path, { portal, body }),
  put: <T,>(path: string, body?: unknown) => request<T>("PUT", path, { portal, body }),
  patch: <T,>(path: string, body?: unknown) => request<T>("PATCH", path, { portal, body }),
  del: <T,>(path: string) => request<T>("DELETE", path, { portal }),
  upload: <T,>(path: string, form: FormData) => request<T>("POST", path, { portal, form }),
});

/** Texto do aviso após cadastrar um usuário (o backend envia o convite por e-mail). */
export function inviteMessage(prefix: string, r: { email_sent?: boolean; temp_password?: string }) {
  const parts = [prefix];
  if (r.email_sent === true) parts.push("Convite enviado por e-mail.");
  if (r.email_sent === false) parts.push("E-mail não enviado (SMTP não configurado).");
  if (r.temp_password) parts.push(`Senha provisória: ${r.temp_password}`);
  return parts.join(" ");
}

/** Abre um download protegido (PDF do ASO, planilhas) passando o token na URL. */
export function downloadUrl(path: string, portal?: Portal, extra: Record<string, string> = {}) {
  const params = new URLSearchParams(extra);
  const token = portal ? getToken(portal) : null;
  if (token) params.set("token", token);
  const qs = params.toString();
  return qs ? `${path}${path.includes("?") ? "&" : "?"}${qs}` : path;
}

/** Baixa um arquivo que exige o cabeçalho Authorization (ex.: exportação XLSX). */
export async function downloadFile(path: string, portal: Portal, filename: string) {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${getToken(portal)}` } });
  if (!res.ok) throw new ApiError(res.status, "Falha no download");
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}
