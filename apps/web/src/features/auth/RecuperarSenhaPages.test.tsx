import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { LoginPage } from "./LoginPage";
import { EsqueciSenhaPage, RedefinirSenhaPage } from "./RecuperarSenhaPages";

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

describe("recuperacao de senha", () => {
  it("so oferece o link na entrada quando o servidor tem e-mail", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ data: { recuperacaoPorEmail: true } })));
    renderWithProviders(<LoginPage />, ["/login"]);
    expect(await screen.findByRole("link", { name: "Esqueci minha senha" })).toHaveAttribute("href", "/esqueci-senha");
  });

  it("confirma o pedido sem dizer se a conta existe", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<EsqueciSenhaPage />, ["/esqueci-senha"]);

    await userEvent.type(screen.getByLabelText(/E-mail/), "alguem@escola.test");
    await userEvent.click(screen.getByRole("button", { name: "Receber o endereço" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Se este e-mail tiver uma conta ativa");
  });

  it("confere as senhas e manda o token que veio depois do #", async () => {
    const fetchMock = vi.fn(async (_url: string, _opcoes?: RequestInit) => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<RedefinirSenhaPage />, ["/redefinir-senha#token-do-link-recebido-por-email"]);

    await userEvent.type(screen.getByLabelText("Nova senha"), "senha-nova-123");
    await userEvent.type(screen.getByLabelText("Repita a nova senha"), "outra-senha-123");
    await userEvent.click(screen.getByRole("button", { name: "Salvar senha" }));
    expect(screen.getByRole("alert")).toHaveTextContent("As senhas não são iguais.");
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByLabelText("Repita a nova senha"));
    await userEvent.type(screen.getByLabelText("Repita a nova senha"), "senha-nova-123");
    await userEvent.click(screen.getByRole("button", { name: "Salvar senha" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Senha criada.");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      token: "token-do-link-recebido-por-email",
      novaSenha: "senha-nova-123"
    });
  });
});
