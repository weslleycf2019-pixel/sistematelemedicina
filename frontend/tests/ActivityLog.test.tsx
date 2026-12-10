import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityLog } from "../src/pages/admin/ActivityLog";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

type SearchRequest = {
  url: URL;
  signal: AbortSignal;
  result: ReturnType<typeof deferred<Response>>;
};

const sessionKey = "tc_token_admin";
const fakeSession = "sessao-ficticia";
const emptyMessage = "Nenhuma atividade encontrada";
const activityPage = "/admin/activity-log";
const appOrigin = window.location.origin;

let requests: SearchRequest[];
let browserLocation: { pathname: string; href: string };

beforeEach(() => {
  requests = [];
  browserLocation = { pathname: activityPage, href: activityPage };
  vi.stubGlobal("location", browserLocation);
  localStorage.clear();
  localStorage.setItem(sessionKey, fakeSession);

  vi.stubGlobal("fetch", vi.fn((path: string, init: RequestInit) => {
    const url = new URL(path, appOrigin);
    expect(url.origin).toBe(appOrigin);
    expect(url.pathname).toBe("/api/admin/activity");
    expect(init.method).toBe("GET");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer " + fakeSession);
    if (!init.signal) throw new Error("Busca sem sinal de cancelamento");

    // Permite concluir até requisições abortadas para testar o descarte da resposta.
    const result = deferred<Response>();
    requests.push({ url, signal: init.signal, result });
    return result.promise;
  }));
});

function activities(description: string, date = "Data fictícia") {
  return [{
    date,
    entries: [{
      time: "09:00",
      type: "ASO",
      desc: description,
      user: "Conta fictícia",
      empresa: "Empresa fictícia",
    }],
  }];
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function respond(request: SearchRequest, body: unknown, status = 200) {
  await act(async () => { request.result.resolve(jsonResponse(body, status)); });
}

function search(value: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
}

function expectParams(request: SearchRequest, type: string, q: string) {
  expect([...request.url.searchParams]).toEqual([["type", type], ["q", q]]);
  expect(request.url.hash).toBe("");
}

describe("Log de Atividades", () => {
  it("mostra o carregamento inicial e agrupa as atividades por data", async () => {
    render(<ActivityLog />);
    expect(requests).toHaveLength(1);
    expectParams(requests[0], "Todos", "");
    expect(screen.getByRole("status")).toHaveAccessibleName("Carregando atividades");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(emptyMessage)).not.toBeInTheDocument();

    await respond(requests[0], [
      ...activities("Primeira atividade", "Dia 1"),
      ...activities("Segunda atividade", "Dia 2"),
    ]);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    const firstGroup = screen.getByText("Dia 1").closest("div")?.parentElement;
    const secondGroup = screen.getByText("Dia 2").closest("div")?.parentElement;
    expect(firstGroup).toHaveTextContent("Primeira atividade");
    expect(firstGroup).not.toHaveTextContent("Segunda atividade");
    expect(secondGroup).toHaveTextContent("Segunda atividade");
    expect(secondGroup).not.toHaveTextContent("Primeira atividade");
  });

  it("busca por texto e exibe o novo resultado", async () => {
    render(<ActivityLog />);
    await respond(requests[0], activities("Resultado anterior"));

    search("exame");
    expectParams(requests[1], "Todos", "exame");
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("Resultado anterior")).not.toBeInTheDocument();

    await respond(requests[1], activities("Resultado da busca"));
    expect(screen.getByText("Resultado da busca")).toBeInTheDocument();
  });

  it("filtra por tipo e preserva o termo da busca", async () => {
    const user = userEvent.setup();
    render(<ActivityLog />);
    search("evento");

    const filter = screen.getByRole("button", { name: "Funcionários" });
    await user.click(filter);
    expectParams(requests[2], "Funcionários", "evento");
    expect(screen.getByRole("textbox")).toHaveValue("evento");
    expect(filter).toHaveClass("bg-primary");

    await respond(requests[2], activities("Resultado filtrado"));
    expect(screen.getByText("Resultado filtrado")).toBeInTheDocument();
  });

  it("descarta um sucesso antigo que chega depois do resultado atual", async () => {
    render(<ActivityLog />);
    search("novo");
    expect(requests[0].signal.aborted).toBe(true);

    await respond(requests[1], activities("Resposta atual"));
    await respond(requests[0], activities("Resposta obsoleta"));

    expect(screen.getByText("Resposta atual")).toBeInTheDocument();
    expect(screen.queryByText("Resposta obsoleta")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("descarta o erro HTTP de uma requisição obsoleta", async () => {
    render(<ActivityLog />);
    search("novo");
    await respond(requests[1], activities("Resposta atual"));
    await respond(requests[0], { detail: "Falha obsoleta" }, 500);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Resposta atual")).toBeInTheDocument();
  });

  it("preserva o carregamento atual após um sucesso e uma falha antigos", async () => {
    render(<ActivityLog />);
    search("primeira busca");
    search("busca atual");

    await respond(requests[0], activities("Sucesso obsoleto"));
    await act(async () => { requests[1].result.reject(new Error("Falha obsoleta")); });

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(requests[2].signal.aborted).toBe(false);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Sucesso obsoleto")).not.toBeInTheDocument();
    expect(screen.queryByText(emptyMessage)).not.toBeInTheDocument();

    await respond(requests[2], activities("Última resposta"));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("Última resposta")).toBeInTheDocument();
  });

  it("mostra a ausência de resultados depois de um sucesso sem entradas", async () => {
    render(<ActivityLog />);
    expect(screen.queryByText(emptyMessage)).not.toBeInTheDocument();

    await respond(requests[0], []);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(emptyMessage)).toBeInTheDocument();
  });

  it("permite recuperar a consulta após uma falha usando os mesmos filtros", async () => {
    const user = userEvent.setup();
    render(<ActivityLog />);
    search("nova tentativa");
    await user.click(screen.getByRole("button", { name: "Auth" }));
    await respond(requests[2], { detail: "Falha fictícia" }, 500);

    expect(screen.getByRole("alert")).toHaveTextContent("Falha fictícia");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText(emptyMessage)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expectParams(requests[3], "Auth", "nova tentativa");
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await respond(requests[3], activities("Consulta recuperada"));
    expect(screen.getByText("Consulta recuperada")).toBeInTheDocument();
  });

  it("aborta a consulta e descarta sua conclusão ao desmontar", async () => {
    const { container, unmount } = render(<ActivityLog />);
    unmount();
    expect(requests[0].signal.aborted).toBe(true);

    await respond(requests[0], activities("Consulta desmontada"));
    expect(container).toBeEmptyDOMElement();
    expect(requests).toHaveLength(1);
  });

  it("envia caracteres especiais como um único parâmetro de pesquisa", async () => {
    render(<ActivityLog />);
    const value = "ação & + / ? = # % São";
    search(value);

    expectParams(requests[1], "Todos", value);
    expect(screen.getByRole("textbox")).toHaveValue(value);

    await respond(requests[1], activities("Resultado com caracteres especiais"));
    expect(screen.getByText("Resultado com caracteres especiais")).toBeInTheDocument();
  });

  it("descarta um 401 que fica obsoleto durante a leitura do corpo", async () => {
    render(<ActivityLog />);
    const body = deferred<unknown>();
    const response = jsonResponse(null, 401);
    const readBody = vi.spyOn(response, "json").mockReturnValue(body.promise);

    await act(async () => { requests[0].result.resolve(response); });
    expect(readBody).toHaveBeenCalledOnce();

    search("atual");
    await act(async () => { body.resolve({ detail: "Sessão obsoleta" }); });
    expect(localStorage.getItem(sessionKey)).toBe(fakeSession);
    expect(browserLocation.href).toBe(activityPage);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await respond(requests[1], []);
    expect(screen.getByText(emptyMessage)).toBeInTheDocument();
  });

  it("mantém a limpeza de sessão e o redirecionamento para um 401 vigente", async () => {
    render(<ActivityLog />);
    await respond(requests[0], { detail: "Sessão fictícia expirada" }, 401);

    expect(localStorage.getItem(sessionKey)).toBeNull();
    expect(browserLocation.href).toBe("/admin/login");
  });

  it("no StrictMode descarta a primeira montagem e mantém apenas a busca ativa", async () => {
    render(<StrictMode><ActivityLog /></StrictMode>);
    expect(requests).toHaveLength(2);
    expect(requests[0].signal.aborted).toBe(true);
    expect(requests[1].signal.aborted).toBe(false);

    await respond(requests[0], activities("Montagem obsoleta"));
    expect(screen.getByRole("status")).toBeInTheDocument();

    await respond(requests[1], activities("Montagem atual"));
    expect(screen.getByText("Montagem atual")).toBeInTheDocument();
    expect(screen.queryByText("Montagem obsoleta")).not.toBeInTheDocument();
  });
});
