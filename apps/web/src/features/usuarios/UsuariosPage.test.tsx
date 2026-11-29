import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { UsuariosPage } from "./UsuariosPage";

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

function entrarComo(papel: string) {
  localStorage.setItem("polar_user", JSON.stringify({ id: "u1", nome: "Quem usa", email: "u1@polar.local", papel }));
}

describe("UsuariosPage", () => {
  it("cadastra sem pedir senha e mostra a senha temporaria gerada", async () => {
    entrarComo("ADM");
    const criado = { id: "u2", nome: "Nova Pessoa", email: "nova@polar.local", papel: "PROFESSOR", ativo: true };
    const fetchMock = vi.fn((url: string, opcoes?: RequestInit) =>
      Promise.resolve(opcoes?.method === "POST" ? json({ data: criado, senhaTemporaria: "R4o!f7e#s2sP" }, 201) : json({ data: [] }))
    );
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<UsuariosPage />, ["/usuarios"]);

    await userEvent.click(await screen.findByRole("button", { name: /Novo usuário/ }));
    expect(screen.queryByLabelText(/Senha/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Nome/), "Nova Pessoa");
    await userEvent.type(screen.getByLabelText(/E-mail/), "nova@polar.local");
    await userEvent.click(screen.getByRole("button", { name: "Salvar usuário" }));

    expect(await screen.findByText("R4o!f7e#s2sP")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, o]) => o?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ nome: "Nova Pessoa", email: "nova@polar.local", papel: "PROFESSOR" });
  });

  it("nao deixa desativar a propria conta nem o unico ADM ativo", async () => {
    entrarComo("ADM");
    const lista = [
      { id: "u1", nome: "Quem usa", email: "u1@polar.local", papel: "ADM", ativo: true },
      { id: "u3", nome: "Prof Ativa", email: "prof@polar.local", papel: "PROFESSOR", ativo: true }
    ];
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({ data: lista }))));
    renderWithProviders(<UsuariosPage />, ["/usuarios"]);

    const botoes = await screen.findAllByRole("button", { name: "Desativar" });
    expect(botoes).toHaveLength(2);
    expect(botoes[0]).toBeDisabled();
    expect(botoes[0]).toHaveAccessibleDescription("Não dá para desativar a própria conta.");
    expect(botoes[1]).toBeEnabled();
  });

  it("desabilita o unico ADM ativo mesmo que nao seja a propria conta", async () => {
    entrarComo("ADM");
    const lista = [
      { id: "u1", nome: "Quem usa", email: "u1@polar.local", papel: "ADM", ativo: false },
      { id: "u4", nome: "Outro Admin", email: "adm@polar.local", papel: "ADM", ativo: true }
    ];
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({ data: lista }))));
    renderWithProviders(<UsuariosPage />, ["/usuarios"]);

    const desativar = await screen.findByRole("button", { name: "Desativar" });
    expect(desativar).toBeDisabled();
    expect(desativar).toHaveAccessibleDescription("É o único administrador ativo.");
  });

  it("a direcao so redefine senha: sem cadastrar nem desativar", async () => {
    entrarComo("DIRETOR");
    const professor = { id: "p1", nome: "Prof Esquecida", email: "prof@polar.local", papel: "PROFESSOR", ativo: true };
    const fetchMock = vi.fn((url: string, opcoes?: RequestInit) =>
      Promise.resolve(opcoes?.method === "POST" ? json({ senhaTemporaria: "Pr0f!e#s9oR2" }) : json({ data: [professor] }))
    );
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<UsuariosPage />, ["/usuarios"]);

    await userEvent.click(await screen.findByRole("button", { name: "Redefinir senha" }));
    expect(screen.queryByRole("button", { name: /Novo usuário/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desativar" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Gerar senha nova" }));

    expect(await screen.findByText("Pr0f!e#s9oR2")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, o]) => o?.method === "POST");
    expect(String(post?.[0])).toContain("/usuarios/p1/redefinir-senha");
  });
});
