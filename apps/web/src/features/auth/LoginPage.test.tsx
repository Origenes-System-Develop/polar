import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import { LoginPage } from "./LoginPage";

describe("LoginPage", () => {
  it("renderiza o formulario de acesso", () => {
    renderWithProviders(<LoginPage />, ["/login"]);

    expect(screen.getByRole("heading", { name: "Entrar no Polar" })).toBeInTheDocument();
    expect(screen.getByLabelText("Usuário ou e-mail")).toBeInTheDocument();
    expect(screen.getByLabelText("Senha")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /entrar$/i })).toBeInTheDocument();
  });

  it("apresenta o painel institucional ao lado do formulario", () => {
    renderWithProviders(<LoginPage />, ["/login"]);

    expect(screen.getByRole("heading", { name: /livro de ocorrências da escola/i })).toBeInTheDocument();
    // "ninguem apaga" so volta quando o banco proibir alterar o historico (item 3 do relatorio).
    expect(screen.getByText(/o histórico não é editado pelo sistema/i)).toBeInTheDocument();
    expect(screen.queryByText(/ninguém apaga/i)).not.toBeInTheDocument();
  });

  // Auditoria de acessibilidade (item 18): o painel rola por dentro em janela baixa e o
  // teclado precisa alcanca-lo (axe scrollable-region-focusable).
  it("deixa o painel de apresentacao alcancavel pelo teclado", () => {
    renderWithProviders(<LoginPage />, ["/login"]);

    const painel = screen.getByRole("region", { name: /livro de ocorrências da escola/i });
    expect(painel).toHaveAttribute("tabindex", "0");
  });
});
