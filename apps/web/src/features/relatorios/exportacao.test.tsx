import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { RelatoriosPage } from "./RelatoriosPage";

const entrar = (papel: string) =>
  localStorage.setItem("polar_user", JSON.stringify({ id: "u1", nome: "Pessoa", email: "p@polar.local", papel }));

// Chamadas de POST /relatorios/exportacoes feitas pela tela.
const exportacoes = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([url]) => String(url).includes("/relatorios/exportacoes"))
    .map(([, opcoes]) => JSON.parse(String(opcoes?.body)) as { formato: string; completa?: boolean });

describe("exportacao dos relatorios", () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("anota a exportacao simples antes de gerar o arquivo", async () => {
    entrar("COORDENADOR");
    renderWithProviders(<RelatoriosPage />, ["/relatorios"]);
    const botao = screen.getByRole("button", { name: "Baixar CSV" });
    await waitFor(() => expect(botao).toBeEnabled());
    expect(screen.queryByLabelText("Incluir descrição, local e testemunhas")).not.toBeInTheDocument();

    await userEvent.click(botao);

    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled());
    expect(exportacoes()).toEqual([expect.objectContaining({ formato: "csv" })]);
    expect(exportacoes()[0]?.completa).toBeUndefined();
  });

  it("a completa pede confirmacao antes de falar com a API", async () => {
    entrar("DIRETOR");
    renderWithProviders(<RelatoriosPage />, ["/relatorios"]);
    const botao = screen.getByRole("button", { name: "Baixar CSV" });
    await waitFor(() => expect(botao).toBeEnabled());

    await userEvent.click(screen.getByLabelText("Incluir descrição, local e testemunhas"));
    await userEvent.click(botao);
    expect(exportacoes()).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Exportar com o texto" }));
    await waitFor(() => expect(exportacoes()).toEqual([expect.objectContaining({ formato: "csv", completa: true })]));
  });
});
