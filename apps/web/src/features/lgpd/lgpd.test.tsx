import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { PrivacidadePage } from "../privacidade/PrivacidadePage";
import { SolicitacoesPage } from "./SolicitacoesPage";

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

const pedido = {
  id: "s1",
  tipo: "ACESSO",
  alunoId: "a1",
  solicitante: "Pessoa Responsável",
  vinculo: "mãe",
  recebidaEm: "2000-01-01",
  prazoEm: "2000-01-16",
  situacao: "ABERTA",
  resposta: ""
};

describe("pedidos sobre dados", () => {
  beforeEach(() => {
    localStorage.setItem("polar_user", JSON.stringify({ id: "u1", nome: "Direção", email: "d@polar.local", papel: "DIRETOR" }));
  });

  it("mostra o prazo vencido e envia a resposta", async () => {
    const fetchMock = vi.fn(async (url: string, opcoes?: RequestInit) => {
      if (opcoes?.method === "PATCH") return json({ data: pedido });
      if (url.includes("/alunos")) return json({ data: [{ id: "a1", nome: "Estudante 01", matricula: "1" }] });
      return json({ data: [pedido] });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<SolicitacoesPage />, ["/solicitacoes"]);

    expect(await screen.findByRole("cell", { name: /16\/01\/2000 Atrasado/ })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/lgpd/solicitacoes?situacao=ABERTA")).toBe(true);

    await userEvent.click(screen.getByRole("button", { name: "Responder" }));
    await userEvent.type(screen.getByLabelText("Resposta ou justificativa"), "Entregue em mãos.");
    await userEvent.click(screen.getByRole("button", { name: "Salvar resposta" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(true));
    const [url, opcoes] = fetchMock.mock.calls.find(([, o]) => o?.method === "PATCH")!;
    expect(url).toBe("/api/lgpd/solicitacoes/s1");
    expect(JSON.parse(String(opcoes?.body))).toEqual({ situacao: "ATENDIDA", resposta: "Entregue em mãos." });
  });
});

describe("pagina de privacidade", () => {
  it("mostra o que a escola informou", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({
          data: {
            nome: "Escola Teste",
            privacidade: {
              controlador: "Secretaria Teste",
              encarregadoNome: "Pessoa Encarregada",
              encarregadoEmail: "dados@escola.test",
              baseLegal: "Execução de políticas públicas",
              canalAtendimento: "Pelo e-mail do encarregado."
            },
            mostrarCategoriaNoAviso: false,
            prazoGuardaAnos: 5
          }
        })
      )
    );
    renderWithProviders(<PrivacidadePage />, ["/privacidade"]);

    expect(await screen.findByText("Secretaria Teste")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "dados@escola.test" })).toHaveAttribute("href", "mailto:dados@escola.test");
    expect(screen.getByText(/Execução de políticas públicas/)).toBeInTheDocument();
    expect(screen.getByText(/por 5 anos/)).toBeInTheDocument();
    expect(screen.queryByText(/além da categoria/)).not.toBeInTheDocument();
  });

  it("sem dados da escola nao afirma controlador, encarregado nem base legal", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { message: "x" } }, 500)));
    renderWithProviders(<PrivacidadePage />, ["/privacidade"]);

    expect(screen.getByText("a escola e a Secretaria da Educação, conforme definido pela rede")).toBeInTheDocument();
    expect(screen.getByText(/ainda não informado/)).toBeInTheDocument();
    expect(screen.getByText(/ainda não informada pela rede/)).toBeInTheDocument();
  });
});
