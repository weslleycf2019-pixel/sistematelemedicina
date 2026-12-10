import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Companies } from "../src/pages/admin/Companies";
import * as hooks from "../src/lib/hooks";
import type { Company } from "../src/lib/types";

const company: Company = {
  id: 10, name: "Serviços do Sul Ltda", razao: "Serviços do Sul Ltda", fantasia: "Clínica do Sul",
  cnpj: "12.345.678/0001-90", cnae: "—", risco: 2, endereco: "—", cidade: "", estado: "SP", telefone: "—",
  email: "—", status: "Ativa", funcionarios: 3, medicos: 2, desde: "—",
};
const another = { ...company, id: 11, name: "Grupo Modelo", razao: "Grupo Modelo", fantasia: "Grupo Modelo", cnpj: "12.ABC.345/01DE-35" };

const request = vi.fn<(path: string, options: RequestInit) => Promise<Response>>();
const dialogPrototype = HTMLDialogElement.prototype;
const originalDialogMethods = ["showModal", "close"].map((name) =>
  [name, Object.getOwnPropertyDescriptor(dialogPrototype, name)] as const);

// O jsdom só precisa representar o estado aberto. Foco e top layer nativos são verificados no navegador.
beforeAll(() => {
  Object.defineProperties(dialogPrototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
});

afterAll(() => {
  for (const [name, descriptor] of originalDialogMethods) {
    if (descriptor) Object.defineProperty(dialogPrototype, name, descriptor);
    else Reflect.deleteProperty(dialogPrototype, name);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  request.mockReset();
  request.mockImplementation(async (path, options) => {
    if (path === "/api/admin/companies" && options.method === "GET") return json([company, another]);
    throw new Error(`Requisição inesperada no teste: ${options.method} ${path}`);
  });
  vi.stubGlobal("fetch", request);
});

function mount() {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <hooks.ToastProvider><Companies /></hooks.ToastProvider>
    </MemoryRouter>,
  );
}

async function table() {
  return within(await screen.findByRole("table"));
}

async function openNew(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Nova Empresa" }));
  return within(screen.getByRole("dialog", { name: "Cadastrar Empresa" }));
}

describe("Empresas (AD03)", () => {
  it("mostra carregamento sem total prematuro e distingue uma base vazia", async () => {
    let resolve!: (value: Response) => void;
    request.mockImplementationOnce(() => new Promise((settle) => { resolve = settle; }));
    mount();
    expect(screen.getByRole("status", { name: "Carregando empresas" })).toBeInTheDocument();
    expect(screen.queryByText("0 cadastradas")).not.toBeInTheDocument();
    await act(async () => { resolve(json([])); });
    expect(screen.getByRole("heading", { name: "Nenhuma empresa cadastrada" })).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma empresa encontrada")).not.toBeInTheDocument();
  });

  it("busca por fantasia, razão social e CNPJ ignorando acentos, espaços e pontuação", async () => {
    mount();
    const list = await table();
    const input = screen.getByRole("textbox", { name: "Buscar empresas" });
    for (const term of ["CLINICA-do-Sul", "servicos do sul ltda.", "12345678000190", "12.345.678/0001-90"]) {
      fireEvent.change(input, { target: { value: term } });
      expect(list.getByRole("link", { name: company.fantasia })).toBeInTheDocument();
      expect(list.queryByRole("link", { name: another.fantasia })).not.toBeInTheDocument();
    }
    fireEvent.change(input, { target: { value: "12abc34501de35" } });
    expect(list.getByRole("link", { name: another.fantasia })).toBeInTheDocument();
  });

  it("oferece limpar pesquisa sem resultado e restaura o foco", async () => {
    const user = userEvent.setup();
    mount();
    await table();
    const input = screen.getByRole("textbox", { name: "Buscar empresas" });
    fireEvent.change(input, { target: { value: "inexistente" } });
    expect(screen.getByRole("heading", { name: "Nenhuma empresa encontrada" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Limpar pesquisa" }));
    expect(input).toHaveFocus();
    expect(input).toHaveValue("");
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("renderiza em cards as informações e as mesmas ações disponíveis na tabela", async () => {
    mount();
    const cards = within(await screen.findByRole("list", { name: "Empresas cadastradas" }));
    const card = within(cards.getAllByRole("listitem")[0]);
    expect(card.getByRole("link", { name: company.fantasia })).toHaveAttribute("href", "/admin/companies/10");
    for (const field of [company.razao, company.cnpj, "Grau de risco", "Funcionários", "Médicos", "Ativa"]) {
      expect(card.getByText(field, { exact: true })).toBeInTheDocument();
    }
    fireEvent.click(card.getByRole("button", { name: `Ações de ${company.fantasia}` }));
    expect(screen.getAllByRole("menuitem").map((element) => element.textContent)).toEqual([
      "Ver detalhes", "Editar empresa", "Desativar empresa",
    ]);
    expect(screen.getByRole("menu").parentElement).toBe(document.body);
  });

  it("valida campos inválidos, mostra rótulos e mantém SP e risco 1 como padrão", async () => {
    const user = userEvent.setup();
    mount();
    await table();
    const dialog = await openNew(user);
    const reason = dialog.getByRole("textbox", { name: "Razão social" });
    expect(reason).toHaveFocus();
    expect(dialog.getByLabelText("Estado")).toHaveValue("SP");
    expect(dialog.getByLabelText("Grau de risco")).toHaveValue("1");
    fireEvent.change(dialog.getByRole("textbox", { name: "CNPJ" }), { target: { value: "12.ABC.345/01DE-34" } });
    fireEvent.change(dialog.getByLabelText("Telefone"), { target: { value: "123" } });
    fireEvent.change(dialog.getByLabelText("E-mail da empresa"), { target: { value: "inválido" } });
    fireEvent.change(dialog.getByLabelText("Nome do gestor"), { target: { value: "Gestor fictício" } });
    await user.click(dialog.getByRole("button", { name: "Cadastrar empresa" }));
    expect(reason).toHaveFocus();
    for (const field of ["Razão social", "CNPJ", "Telefone", "E-mail da empresa", "E-mail do gestor"]) {
      expect(dialog.getByRole("textbox", { name: field })).toHaveAttribute("aria-invalid", "true");
    }
    expect(request.mock.calls).toHaveLength(1);
  });

  it.each([
    ["12abc34501de35", "12.ABC.345/01DE-35"],
    ["12345678000195", "12.345.678/0001-95"],
  ])("cadastra CNPJ válido %s uma vez e atualiza a lista sem revelar credenciais", async (input, formatted) => {
    const user = userEvent.setup();
    let resolve!: (value: Response) => void;
    mount();
    const list = await table();
    request.mockImplementationOnce(() => new Promise((settle) => { resolve = settle; }));
    const dialog = await openNew(user);
    fireEvent.change(dialog.getByRole("textbox", { name: "Razão social" }), { target: { value: "  Empresa fictícia  " } });
    fireEvent.change(dialog.getByRole("textbox", { name: "CNPJ" }), { target: { value: input } });
    fireEvent.change(dialog.getByLabelText("Telefone"), { target: { value: "+55 (11) 91234-5678" } });
    fireEvent.change(dialog.getByLabelText("E-mail do gestor"), { target: { value: "gestor@example.invalid" } });
    await user.click(dialog.getByRole("button", { name: "Cadastrar empresa" }));
    const pending = dialog.getByRole("button", { name: "Salvando…" });
    expect(pending).toBeDisabled();
    fireEvent.submit(dialog.getByRole("textbox", { name: "Razão social" }).closest("form")!);
    expect(request.mock.calls).toHaveLength(2);
    const [url, options] = request.mock.calls[1];
    expect(url).toBe("/api/admin/companies");
    expect(options.method).toBe("POST");
    expect(JSON.parse(String(options.body))).toMatchObject({
      razao: "Empresa fictícia", cnpj: formatted, gestor_nome: "", gestor_email: "gestor@example.invalid",
    });
    const saved = { ...company, id: 12, razao: "Empresa fictícia", fantasia: "Empresa fictícia", cnpj: formatted };
    await act(async () => { resolve(json({ ...saved, email_sent: false, temp_password: "segredo-de-teste" }, 201)); });
    expect(list.getByRole("link", { name: saved.fantasia })).toBeInTheDocument();
    expect(screen.getByText("Empresa cadastrada. O envio do convite não foi confirmado.")).toBeInTheDocument();
    expect(screen.queryByText(/segredo-de-teste/)).not.toBeInTheDocument();
  });

  it("armazena apenas os dados da empresa após o cadastro", async () => {
    const saved = { ...company, id: 12, razao: "Empresa fictícia", fantasia: "Empresa fictícia", cnpj: "12.345.678/0001-95" };
    const setData = vi.fn();
    const listHook = vi.spyOn(hooks, "useApi").mockReturnValue({
      data: [company], setData, error: null, loading: false, reload: vi.fn(),
    });
    try {
      const user = userEvent.setup();
      request.mockResolvedValueOnce(json({
        ...saved, temp_password: "senha-ficticia", email_sent: true, token: "token-ficticio", metadata: { source: "teste" },
      }, 201));
      mount();
      const dialog = await openNew(user);
      await user.type(dialog.getByRole("textbox", { name: "Razão social" }), saved.razao);
      await user.type(dialog.getByRole("textbox", { name: "CNPJ" }), saved.cnpj);
      await user.click(dialog.getByRole("button", { name: "Cadastrar empresa" }));
      await waitFor(() => expect(setData).toHaveBeenCalledOnce());
      expect(request).toHaveBeenCalledWith("/api/admin/companies", expect.objectContaining({ method: "POST" }));
      const [update] = setData.mock.calls[0];
      expect(update([company])).toStrictEqual([company, saved]);
    } finally {
      listHook.mockRestore();
    }
  });

  it.each([
    ["com máscara", "6201-5/01", "6201-5/01"],
    ["com ponto na máscara", "62.01-5/01", "62.01-5/01"],
    ["sem máscara e com zero inicial", "0111301", "0111301"],
    ["em branco", "   ", ""],
  ])("cadastra a empresa com CNAE %s", async (_label, input, expected) => {
    const user = userEvent.setup();
    mount();
    const dialog = await openNew(user);
    fireEvent.change(dialog.getByRole("textbox", { name: "Razão social" }), { target: { value: "Empresa fictícia" } });
    fireEvent.change(dialog.getByRole("textbox", { name: "CNPJ" }), { target: { value: "12345678000195" } });
    fireEvent.change(dialog.getByRole("textbox", { name: "CNAE" }), { target: { value: input } });
    request.mockResolvedValueOnce(json({ ...company, id: 12, cnae: expected }, 201));
    await user.click(dialog.getByRole("button", { name: "Cadastrar empresa" }));
    expect(request.mock.calls).toHaveLength(2);
    const [path, options] = request.mock.calls[1];
    expect(path).toBe("/api/admin/companies");
    expect(options.method).toBe("POST");
    expect(JSON.parse(String(options.body))).toMatchObject({ cnae: expected });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each(["620150", "62015010", "620A-5/01", "6201/5-01"])(
    "bloqueia o cadastro com CNAE inválido %s e associa o erro ao campo",
    async (input) => {
      const user = userEvent.setup();
      mount();
      const dialog = await openNew(user);
      fireEvent.change(dialog.getByRole("textbox", { name: "Razão social" }), { target: { value: "Empresa fictícia" } });
      fireEvent.change(dialog.getByRole("textbox", { name: "CNPJ" }), { target: { value: "12345678000195" } });
      const cnae = dialog.getByRole("textbox", { name: "CNAE" });
      fireEvent.change(cnae, { target: { value: input } });
      await user.click(dialog.getByRole("button", { name: "Cadastrar empresa" }));
      expect(cnae).toBeInvalid();
      expect(cnae).toHaveAccessibleDescription(/Informe um CNAE/);
      expect(cnae).toHaveFocus();
      expect(request.mock.calls).toHaveLength(1);
    },
  );

  it.each(["  CNAE legado  ", ""])("permite editar outro campo com CNAE legado intacto ou limpo (%j)", async (nextCnae) => {
    const legacy = { ...company, cnae: "  CNAE legado  " };
    request.mockResolvedValueOnce(json([legacy]));
    const user = userEvent.setup();
    mount();
    const list = await table();
    await user.click(list.getByRole("button", { name: `Ações de ${legacy.fantasia}` }));
    await user.click(screen.getByRole("menuitem", { name: "Editar empresa" }));
    const dialog = within(screen.getByRole("dialog", { name: "Editar Empresa" }));
    const cnae = dialog.getByRole("textbox", { name: "CNAE" });
    expect(cnae).toHaveValue(legacy.cnae);
    fireEvent.change(cnae, { target: { value: "inválido novo" } });
    await user.click(dialog.getByRole("button", { name: "Salvar alterações" }));
    expect(cnae).toHaveAccessibleDescription(/Informe um CNAE/);
    expect(request.mock.calls).toHaveLength(1);
    fireEvent.change(cnae, { target: { value: nextCnae } });
    fireEvent.change(dialog.getByLabelText("Nome fantasia"), { target: { value: "Clínica editada" } });
    request.mockResolvedValueOnce(json({ ...legacy, cnae: nextCnae, fantasia: "Clínica editada" }));
    await user.click(dialog.getByRole("button", { name: "Salvar alterações" }));
    expect(request.mock.calls).toHaveLength(2);
    const [path, options] = request.mock.calls[1];
    expect(path).toBe("/api/admin/companies/10");
    expect(options.method).toBe("PUT");
    expect(JSON.parse(String(options.body))).toMatchObject({ cnae: nextCnae, fantasia: "Clínica editada" });
    expect(list.getByRole("link", { name: "Clínica editada" })).toBeInTheDocument();
  });

  it("edita e relê o registro salvo mantendo o CNPJ legado intocado", async () => {
    const user = userEvent.setup();
    mount();
    const list = await table();
    const menu = list.getByRole("button", { name: `Ações de ${company.fantasia}` });
    await user.click(menu);
    await user.click(screen.getByRole("menuitem", { name: "Editar empresa" }));
    const dialog = within(screen.getByRole("dialog", { name: "Editar Empresa" }));
    expect(dialog.queryByLabelText("E-mail do gestor")).not.toBeInTheDocument();
    expect(dialog.getByRole("textbox", { name: "CNPJ" })).toHaveAccessibleDescription(/será mantido/);
    fireEvent.change(dialog.getByLabelText("Nome fantasia"), { target: { value: "Clínica editada" } });
    request.mockResolvedValueOnce(json({ ...company, fantasia: "Clínica editada" }));
    await user.click(dialog.getByRole("button", { name: "Salvar alterações" }));
    expect(request.mock.calls[1][0]).toBe("/api/admin/companies/10");
    expect(request.mock.calls[1][1].method).toBe("PUT");
    expect(JSON.parse(String(request.mock.calls[1][1].body))).toMatchObject({ cnpj: company.cnpj, fantasia: "Clínica editada" });
    expect(list.getByRole("link", { name: "Clínica editada" })).toBeInTheDocument();
    expect(menu).toHaveFocus();
  });

  it("mantém o cadastro aberto ao receber conflito e liga o erro ao CNPJ", async () => {
    const user = userEvent.setup();
    mount();
    await table();
    const dialog = await openNew(user);
    fireEvent.change(dialog.getByRole("textbox", { name: "Razão social" }), { target: { value: "Empresa fictícia" } });
    const cnpj = dialog.getByRole("textbox", { name: "CNPJ" });
    fireEvent.change(cnpj, { target: { value: "12ABC34501DE35" } });
    request.mockResolvedValueOnce(json({ detail: "CNPJ já cadastrado" }, 409));
    await user.click(dialog.getByRole("button", { name: "Cadastrar empresa" }));
    expect(cnpj).toHaveAccessibleDescription("Este CNPJ já está cadastrado.");
    expect(cnpj).toHaveFocus();
    expect(cnpj).toHaveValue("12ABC34501DE35");
    expect(dialog.getByRole("button", { name: "Cadastrar empresa" })).toBeEnabled();
  });

  it("permite tentar novamente depois de uma falha da listagem", async () => {
    const user = userEvent.setup();
    request.mockResolvedValueOnce(json({ detail: "Falha fictícia" }, 500));
    mount();
    await user.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("trata falha de status e permite desativar e reativar com confirmação explícita", async () => {
    const user = userEvent.setup();
    mount();
    const list = await table();
    const row = within(list.getByRole("row", { name: /Clínica do Sul/ }));
    const menu = row.getByRole("button", { name: `Ações de ${company.fantasia}` });
    await user.click(menu);
    await user.click(screen.getByRole("menuitem", { name: "Desativar empresa" }));
    const off = within(screen.getByRole("dialog", { name: "Desativar empresa" }));
    expect(off.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    request.mockResolvedValueOnce(json({}, 500));
    await user.click(off.getByRole("button", { name: "Desativar empresa" }));
    expect(off.getByRole("alert")).toHaveTextContent(/Não foi possível alterar o status/);
    expect(row.getByText("Ativa")).toBeInTheDocument();
    request.mockResolvedValueOnce(json({ ...company, status: "Inativa" }));
    await user.click(off.getByRole("button", { name: "Desativar empresa" }));
    expect(row.getByText("Inativa")).toBeInTheDocument();
    await user.click(menu);
    await user.click(screen.getByRole("menuitem", { name: "Reativar empresa" }));
    const on = within(screen.getByRole("dialog", { name: "Reativar empresa" }));
    request.mockResolvedValueOnce(json(company));
    await user.click(on.getByRole("button", { name: "Reativar empresa" }));
    expect(row.getByText("Ativa")).toBeInTheDocument();
    expect(request.mock.calls.slice(1).map(([path, init]) => [path, init.method, JSON.parse(String(init.body))])).toEqual([
      ["/api/admin/companies/10/status", "PATCH", { active: false }],
      ["/api/admin/companies/10/status", "PATCH", { active: false }],
      ["/api/admin/companies/10/status", "PATCH", { active: true }],
    ]);
  });

  it("navega pelo menu com teclado e contém e restaura o foco do diálogo", async () => {
    const user = userEvent.setup();
    mount();
    const list = await table();
    const trigger = list.getByRole("button", { name: `Ações de ${company.fantasia}` });
    trigger.focus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Ver detalhes" })).toHaveFocus();
    await user.keyboard("{End}");
    expect(screen.getByRole("menuitem", { name: "Desativar empresa" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    const dialog = within(screen.getByRole("dialog", { name: "Editar Empresa" }));
    expect(dialog.getByRole("textbox", { name: "Razão social" })).toHaveFocus();
    const first = dialog.getByRole("button", { name: "Fechar diálogo" });
    const last = dialog.getByRole("button", { name: "Salvar alterações" });
    last.focus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
