import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../src/lib/hooks";
import { CompanyDetail } from "../src/pages/admin/CompanyDetail";
import type { Company } from "../src/lib/types";

const company: Company = {
  id: 7, name: "Empresa Modelo", razao: "Empresa Modelo", fantasia: "Modelo",
  cnpj: "12.ABC.345/01DE-35", cnae: "6201-5/01", risco: 2, endereco: "—", cidade: "", estado: "SP",
  telefone: "—", email: "—", status: "Ativa", funcionarios: 1, medicos: 1, desde: "—",
};
const employee = {
  id: 1, name: "Funcionário Modelo", cpf: "000.000.000-00", cargo: "Técnico", dept: "Operações", status: "Afastado",
  ultimo: "01/02/2026", proximo: "01/02/2027", periodico: "Em dia", periodico_variant: "success",
};
const doctor = { id: 2, name: "Médica Modelo", crm: "00000 / SP", esp: "Medicina do Trabalho", coord: true, desde: "02/02/2026" };
const candidate = { id: 3, name: "Médico de Teste", crm: "00001 / SP" };
const admin = { id: 10, name: "Admin Modelo", email: "admin@example.invalid", role: "Admin", active: true, acesso: "Nunca acessou" };
const operator = { id: 11, name: "Operador Modelo", email: "operador@example.invalid", role: "Operador", active: true, acesso: "Nunca acessou" };
const details = {
  company,
  stats: { funcionarios: 1, consultas: 3, asos: 2, vencidos: 0 },
  alerts: { vencidos: 0, asos_pendentes: 1, agendadas_semana: 4 },
  employees: [employee, { ...employee, id: 2, name: "Ex-funcionário Modelo", status: "Desligado" }],
  doctors: [doctor], users: [admin, operator],
};
const detailPath = "/api/admin/companies/7";
const request = vi.fn<(path: string, options: RequestInit) => Promise<Response>>();
const methods = ["showModal", "close"] as const;
const descriptors = methods.map((name) => Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, name));

beforeAll(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
});
afterAll(() => {
  methods.forEach((name, index) => {
    const descriptor = descriptors[index];
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  });
});

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

let detail: typeof details;
let respondToAction: (path: string, options: RequestInit) => Promise<Response>;

beforeEach(() => {
  detail = structuredClone(details);
  respondToAction = async (path, options) => { throw new Error(`Requisição inesperada: ${options.method} ${path}`); };
  request.mockReset();
  request.mockImplementation(async (path, options) => path === detailPath && options.method === "GET"
    ? json(detail)
    : respondToAction(path, options));
  vi.stubGlobal("fetch", request);
});

function mount() {
  return render(
    <MemoryRouter initialEntries={["/admin/companies/7"]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider><Routes><Route path="/admin/companies/:id" element={<CompanyDetail />} /></Routes></ToastProvider>
    </MemoryRouter>,
  );
}

async function tab(user: ReturnType<typeof userEvent.setup>, title: string) {
  await user.click(await screen.findByRole("tab", { name: title }));
  return within(screen.getByRole("tabpanel", { name: title }));
}

async function action(user: ReturnType<typeof userEvent.setup>, person: string, label: string) {
  const table = within(screen.getByRole("table"));
  await user.click(table.getByRole("button", { name: `Ações de ${person}` }));
  const menu = screen.getByRole("menu");
  expect(menu.parentElement).toBe(document.body);
  await user.click(within(menu).getByRole("menuitem", { name: label }));
  return within(screen.getByRole("dialog", { name: label }));
}

function bodies(path: string, method: string) {
  return request.mock.calls.filter(([url, options]) => url === path && options.method === method)
    .map(([, options]) => options.body ? JSON.parse(String(options.body)) : undefined);
}

describe("Ficha da empresa (AD04)", () => {
  it("explicita a mesma população na ficha e na aba, com navegação por teclado", async () => {
    const user = userEvent.setup();
    mount();
    const overview = await screen.findByRole("tab", { name: "Visão Geral" });
    expect(screen.getByText("Funcionários não desligados").nextElementSibling).toHaveTextContent("1");
    expect(screen.getByText("Consultas realizadas").nextElementSibling).toHaveTextContent("3");
    expect(screen.getByText("4 consultas agendadas nos próximos 7 dias")).toBeVisible();
    overview.focus();
    await user.keyboard("{ArrowRight}");
    const employees = screen.getByRole("tab", { name: "Funcionários" });
    expect(employees).toHaveFocus();
    expect(employees).toHaveAttribute("aria-selected", "true");
    expect(employees).toHaveAttribute("aria-controls", screen.getByRole("tabpanel").id);
    expect(screen.getByText(/de 2 registros/)).toHaveTextContent("1 não desligados de 2 registros");
    expect(within(screen.getByRole("table")).getByText("Desligado")).toBeInTheDocument();
    const cards = within(screen.getByRole("list", { name: "Funcionários da empresa" }));
    const employeeCard = cards.getByText(employee.name).closest("li")!;
    expect(within(employeeCard).getByText(employee.cpf)).toBeInTheDocument();
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Usuários do Portal" })).toHaveFocus();
    await user.keyboard("{Home}");
    expect(overview).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Editar" }));
    expect(within(screen.getByRole("dialog", { name: "Editar Empresa" })).getByRole("textbox", { name: "CNAE" })).toHaveValue(company.cnae);
  });

  it("oferece estados vazios distintos para as listas da ficha", async () => {
    const user = userEvent.setup();
    detail = { ...detail, employees: [], doctors: [], users: [], stats: { ...detail.stats, funcionarios: 0 } };
    mount();
    const employees = await tab(user, "Funcionários");
    expect(employees.getByText("Nenhum funcionário registrado para esta empresa.")).toBeVisible();
    const doctors = await tab(user, "Médicos Vinculados");
    expect(doctors.getByText("Esta empresa ainda não tem médicos vinculados.")).toBeVisible();
    const users = await tab(user, "Usuários do Portal");
    expect(users.getByText("Nenhum usuário cadastrado para o portal desta empresa.")).toBeVisible();
  });

  it("distingue carregamento, falha com nova tentativa e falta de médicos disponíveis", async () => {
    const user = userEvent.setup();
    let finish!: (response: Response) => void;
    respondToAction = () => new Promise<Response>((resolve) => { finish = resolve; });
    mount();
    await tab(user, "Médicos Vinculados");
    await user.click(screen.getByRole("button", { name: "Vincular médico" }));
    const dialog = within(screen.getByRole("dialog", { name: "Vincular médico" }));
    expect(dialog.getByRole("status")).toHaveTextContent("Carregando médicos disponíveis");
    await act(async () => { finish(json({}, 500)); });
    expect(dialog.getByText("Não foi possível carregar os médicos disponíveis.")).toBeVisible();
    respondToAction = async () => json([doctor]);
    await user.click(dialog.getByRole("button", { name: "Tentar novamente" }));
    expect(await dialog.findByText("Nenhum médico ativo disponível para vínculo com esta empresa.")).toBeVisible();
    expect(dialog.getByRole("button", { name: "Vincular médico" })).toBeDisabled();
  });

  it("vincula apenas um médico por envio e atualiza a substituição de coordenador", async () => {
    const user = userEvent.setup();
    let finish!: (response: Response) => void;
    respondToAction = (path) => path === "/api/admin/doctors-options"
      ? Promise.resolve(json([doctor, candidate]))
      : new Promise<Response>((resolve) => { finish = resolve; });
    mount();
    await tab(user, "Médicos Vinculados");
    await user.click(screen.getByRole("button", { name: "Vincular médico" }));
    const dialog = within(screen.getByRole("dialog", { name: "Vincular médico" }));
    const select = await dialog.findByRole("combobox", { name: "Médico" });
    expect(within(select).queryByRole("option", { name: /Médica Modelo/ })).not.toBeInTheDocument();
    expect(dialog.getByText(/deixa a coordenação e mantém o vínculo/)).toHaveTextContent(doctor.name);
    await user.selectOptions(select, "3");
    await user.click(dialog.getByRole("checkbox", { name: /coordenador do PCMSO/ }));
    await user.click(dialog.getByRole("button", { name: "Vincular médico" }));
    expect(dialog.getByRole("button", { name: "Vinculando…" })).toBeDisabled();
    fireEvent.submit(select.closest("form")!);
    expect(bodies(`${detailPath}/doctors`, "POST")).toEqual([{ doctor_id: 3, coordenador: true }]);
    detail.doctors = [{ ...doctor, coord: false }, { ...doctor, ...candidate }];
    await act(async () => { finish(json({ ok: true }, 201)); });
    const table = within(screen.getByRole("table"));
    expect(within(table.getByRole("row", { name: /Médico de Teste/ })).getByText("Coordenador PCMSO")).toBeInTheDocument();
    expect(within(table.getByRole("row", { name: /Médica Modelo/ })).queryByText("Coordenador PCMSO")).not.toBeInTheDocument();
  });

  it("valida o convite, impede duplicação e informa a falta de confirmação sem exibir a credencial", async () => {
    const user = userEvent.setup();
    let finish!: (response: Response) => void;
    respondToAction = () => new Promise<Response>((resolve) => { finish = resolve; });
    mount();
    await tab(user, "Usuários do Portal");
    await user.click(screen.getByRole("button", { name: "Convidar usuário" }));
    const dialog = within(screen.getByRole("dialog", { name: "Convidar usuário" }));
    const email = dialog.getByRole("textbox", { name: "E-mail" });
    const name = dialog.getByRole("textbox", { name: "Nome" });
    await user.type(email, "inválido");
    await user.click(dialog.getByRole("button", { name: "Convidar usuário" }));
    expect(name).toHaveFocus();
    expect(email).toHaveAccessibleDescription("Informe um e-mail válido.");
    expect(bodies(`${detailPath}/users`, "POST")).toHaveLength(0);
    await user.type(name, "Pessoa Fictícia");
    await user.clear(email);
    await user.type(email, "PESSOA@EXAMPLE.INVALID");
    await user.selectOptions(dialog.getByRole("combobox", { name: "Perfil" }), "Visualizador");
    await user.click(dialog.getByRole("button", { name: "Convidar usuário" }));
    fireEvent.submit(email.closest("form")!);
    expect(bodies(`${detailPath}/users`, "POST")).toEqual([{
      name: "Pessoa Fictícia", email: "pessoa@example.invalid", company_role: "Visualizador",
    }]);
    await act(async () => { finish(json({ ok: true, email_sent: false, temp_password: "credencial-ficticia" }, 201)); });
    expect(screen.getByText("Usuário cadastrado. O envio do convite não foi confirmado.")).toBeVisible();
    expect(screen.queryByText(/credencial-ficticia/)).not.toBeInTheDocument();
  });

  it("bloqueia alterar o perfil ou remover o único administrador ativo", async () => {
    const user = userEvent.setup();
    mount();
    await tab(user, "Usuários do Portal");
    const role = await action(user, admin.name, "Alterar perfil");
    await user.selectOptions(role.getByRole("combobox", { name: "Perfil" }), "Operador");
    expect(role.getByText(/manter pelo menos um administrador/)).toBeVisible();
    expect(role.getByRole("button", { name: "Salvar alterações" })).toBeDisabled();
    await user.click(role.getByRole("button", { name: "Cancelar" }));
    const removal = await action(user, admin.name, "Remover acesso");
    expect(removal.getByRole("button", { name: "Remover acesso" })).toBeDisabled();
    expect(request.mock.calls).toHaveLength(1);
  });

  it("mantém o perfil após conflito do servidor e atualiza após alteração confirmada", async () => {
    const user = userEvent.setup();
    detail.users[1].role = "Admin";
    respondToAction = async () => json({ detail: "Rejeição simulada" }, 409);
    mount();
    await tab(user, "Usuários do Portal");
    const dialog = await action(user, operator.name, "Alterar perfil");
    await user.selectOptions(dialog.getByRole("combobox", { name: "Perfil" }), "Visualizador");
    await user.click(dialog.getByRole("button", { name: "Salvar alterações" }));
    expect(dialog.getByRole("alert")).toHaveTextContent("manter pelo menos um administrador");
    respondToAction = async () => {
      detail.users[1].role = "Visualizador";
      return json({ ok: true, role: "Visualizador" });
    };
    await user.click(dialog.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await within(screen.getByRole("table")).findByText("Visualizador")).toBeInTheDocument();
    expect(bodies("/api/admin/users/11/company-role", "PUT")).toEqual([{ company_role: "Visualizador" }, { company_role: "Visualizador" }]);
  });

  it("remove e devolve acesso após a confirmação do status pela API", async () => {
    const user = userEvent.setup();
    respondToAction = async (_path, options) => {
      const { active } = JSON.parse(String(options.body));
      detail.users[1].active = active;
      return json({ ok: true, active });
    };
    mount();
    await tab(user, "Usuários do Portal");
    const removal = await action(user, operator.name, "Remover acesso");
    await user.click(removal.getByRole("button", { name: "Remover acesso" }));
    expect(await within(screen.getByRole("table")).findByText("Sem acesso")).toBeInTheDocument();
    const restoration = await action(user, operator.name, "Devolver acesso");
    await user.click(restoration.getByRole("button", { name: "Devolver acesso" }));
    expect(await screen.findByText("Acesso devolvido")).toBeVisible();
    expect(bodies("/api/admin/users/11/status", "PATCH")).toEqual([{ active: false }, { active: true }]);
  });

  it("trata falha no reenvio e só confirma envio quando a API confirma", async () => {
    const user = userEvent.setup();
    respondToAction = async () => json({ detail: "Mensagem interna fictícia" }, 502);
    mount();
    await tab(user, "Usuários do Portal");
    const dialog = await action(user, operator.name, "Reenviar convite");
    await user.click(dialog.getByRole("button", { name: "Reenviar convite" }));
    expect(dialog.getByRole("alert")).toHaveTextContent("Não foi possível concluir a ação");
    respondToAction = async () => json({ ok: true, email_sent: true, temp_password: "credencial-ficticia" });
    await user.click(dialog.getByRole("button", { name: "Reenviar convite" }));
    expect(await screen.findByText("Envio do novo convite confirmado.")).toBeVisible();
    expect(screen.queryByText(/credencial-ficticia|sessão encerrada/)).not.toBeInTheDocument();
    expect(bodies("/api/admin/users/11/resend-invite", "POST")).toHaveLength(2);
  });

  it("mostra conflito de e-mail no campo e atualiza o endereço confirmado", async () => {
    const user = userEvent.setup();
    respondToAction = async () => json({}, 409);
    mount();
    await tab(user, "Usuários do Portal");
    const dialog = await action(user, operator.name, "Alterar e-mail de login");
    const field = dialog.getByRole("textbox", { name: "Novo e-mail" });
    await user.clear(field);
    await user.type(field, "NOVA@EXAMPLE.INVALID");
    await user.click(dialog.getByRole("button", { name: "Salvar alterações" }));
    expect(field).toHaveAccessibleDescription("Já existe uma conta com este e-mail.");
    expect(field).toHaveFocus();
    respondToAction = async () => {
      detail.users[1].email = "nova@example.invalid";
      return json({ ok: true, email: detail.users[1].email });
    };
    await user.click(dialog.getByRole("button", { name: "Salvar alterações" }));
    expect(await within(screen.getByRole("table")).findByText("nova@example.invalid")).toBeInTheDocument();
    expect(bodies("/api/admin/users/11/email", "PUT")).toEqual([{ email: "nova@example.invalid" }, { email: "nova@example.invalid" }]);
  });
});
