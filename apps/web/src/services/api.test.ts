import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "./api";

function respostaNaoAutorizada(message: string): Response {
  return new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message } }), {
    status: 401,
    headers: { "Content-Type": "application/json" }
  });
}

describe("apiRequest com 401", () => {
  beforeEach(() => {
    // Ja na tela de login: evita o redirecionamento, que o jsdom nao implementa.
    window.history.pushState({}, "", "/login");
  });

  it("no login mostra a mensagem da API em vez de sessao expirada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respostaNaoAutorizada("E-mail ou senha invalidos.")));

    const erro = await apiRequest("/auth/login", { method: "POST", body: "{}" }).catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(ApiError);
    expect(erro).toMatchObject({ message: "E-mail ou senha invalidos.", status: 401 });
  });

  it("nas demais rotas trata como sessao expirada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respostaNaoAutorizada("Sessao invalida ou expirada.")));

    const erro = await apiRequest("/ocorrencias").catch((e: unknown) => e);

    expect(erro).toMatchObject({ message: "Sua sessão expirou. Entre de novo.", status: 401 });
  });

  it("manda o cookie de sessao e nunca um token no cabecalho", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/ocorrencias");

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/ocorrencias");
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
  });

  it("descarta o usuario guardado, para o app nao achar que ainda ha login", async () => {
    localStorage.setItem("polar_user", JSON.stringify({ id: "u1" }));
    vi.stubGlobal("fetch", vi.fn(async () => respostaNaoAutorizada("Sessao invalida ou expirada.")));

    await apiRequest("/ocorrencias").catch(() => null);

    expect(localStorage.getItem("polar_user")).toBeNull();
  });
});
