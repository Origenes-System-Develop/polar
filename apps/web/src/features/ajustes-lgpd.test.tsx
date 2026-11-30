import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { DetalheOcorrenciaPage } from "./ocorrencias/DetalheOcorrenciaPage";
import { PedidoDadosPage } from "./privacidade/PedidoDadosPage";

const logarComo = (papel: string) =>
  localStorage.setItem("polar_user", JSON.stringify({ id: "u9", nome: "Pessoa", email: "p@polar.local", papel }));

const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });

// Troca so as rotas informadas; o resto segue o simulado de sempre.
function simular(rotas: Array<[RegExp, (init?: RequestInit) => Response]>) {
  const original = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const achada = rotas.find(([padrao]) => padrao.test(String(input)));
    return achada ? achada[1](init) : original(input, init);
  });
}

const envio = (padrao: RegExp) => vi.mocked(fetch).mock.calls.find(([url, init]) => padrao.test(String(url)) && init?.method === "POST");

const detalhe = () =>
  renderWithProviders(
    <Routes>
      <Route path="/ocorrencias/:id" element={<DetalheOcorrenciaPage />} />
    </Routes>,
    ["/ocorrencias/o1"]
  );

describe("Pedido do titular pela pagina publica", () => {
  it("envia sem login e mostra o numero e o prazo", async () => {
    simular([[/\/publico\/solicitacoes$/, () => json({ protocolo: "abc12345", prazoEm: "2026-12-14" }, 201)]]);
    const user = userEvent.setup();
    renderWithProviders(<PedidoDadosPage />, ["/pedido-sobre-dados"]);
    const botao = screen.getByRole("button", { name: "Enviar pedido" });
    expect(botao).toBeDisabled();

    await user.type(screen.getByLabelText(/^Seu nome/), "Maria Responsavel");
    await user.type(screen.getByLabelText(/^E-mail ou telefone/), "maria@familia.test");
    await user.click(botao);

    expect(await screen.findByRole("status")).toHaveTextContent("abc12345");
    expect(screen.getByRole("status")).toHaveTextContent("14/12/2026");
    expect(JSON.parse(String(envio(/publico/)?.[1]?.body))).toMatchObject({ tipo: "ACESSO", solicitante: "Maria Responsavel", site: "" });
  });
});

describe("Retificacao e resumo para a Conviva", () => {
  it("a coordenacao anota a retificacao e so copia o relato depois de confirmar", async () => {
    logarComo("COORDENADOR");
    simular([
      [/\/retificacoes$/, () => json({}, 201)],
      [/\/resumo-conviva$/, () => json({ texto: "Categoria: Atraso" })]
    ]);
    const user = userEvent.setup();
    detalhe();

    await user.type(await screen.findByLabelText(/^O que precisa ser corrigido/), "Onde se le patio, leia-se quadra.");
    await user.click(screen.getByRole("button", { name: "Anotar retificação" }));
    expect(JSON.parse(String(envio(/retificacoes/)?.[1]?.body))).toEqual({ texto: "Onde se le patio, leia-se quadra." });

    await user.click(await screen.findByRole("checkbox", { name: "Incluir o relato escrito" }));
    await user.click(screen.getByRole("button", { name: "Copiar resumo para a Conviva" }));
    expect(envio(/resumo-conviva/)).toBeUndefined();
    await user.click(screen.getByRole("button", { name: "Copiar com o relato" }));
    expect(await screen.findByText("Resumo copiado.")).toBeInTheDocument();
    expect(JSON.parse(String(envio(/resumo-conviva/)?.[1]?.body))).toEqual({ comRelato: true });
  });

  it("o professor nao ve nenhum dos dois", async () => {
    logarComo("PROFESSOR");
    detalhe();
    expect(await screen.findByText("Discussao recorrente no intervalo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anotar retificação" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar resumo para a Conviva" })).not.toBeInTheDocument();
  });
});
