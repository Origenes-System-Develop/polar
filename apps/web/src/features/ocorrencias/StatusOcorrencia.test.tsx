import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { Aviso } from "../../components/ui/Aviso";
import { DetalheOcorrenciaPage } from "./DetalheOcorrenciaPage";
import { OcorrenciasListPage } from "./OcorrenciasListPage";

function logarComo(papel: string) {
  localStorage.setItem("polar_user", JSON.stringify({ id: "u9", nome: "Pessoa", email: "p@polar.local", papel }));
}

// A ocorrencia o1 do mock esta EM_ANALISE e a o2 REGISTRADA: ambas esperam a coordenacao.
describe("Lista de pendencias", () => {
  it("o link vindo do painel mostra so o que espera o perfil e permite ver tudo", async () => {
    logarComo("DIRETOR");
    const user = userEvent.setup();
    renderWithProviders(<OcorrenciasListPage />, ["/ocorrencias?pendentes=1"]);

    expect(await screen.findByText("Mostrando só o que espera por você.")).toBeInTheDocument();
    expect(screen.getByText("Nada encontrado com esses filtros.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ver todas" }));
    expect(await screen.findByText("Estudante 01")).toBeInTheDocument();
    expect(screen.queryByText("Mostrando só o que espera por você.")).not.toBeInTheDocument();
  });

  it("para a coordenacao, mantem as duas ocorrencias pendentes", async () => {
    logarComo("COORDENADOR");
    renderWithProviders(<OcorrenciasListPage />, ["/ocorrencias?pendentes=1"]);

    expect(await screen.findByText("Estudante 01")).toBeInTheDocument();
    expect(screen.getByText("Estudante 02")).toBeInTheDocument();
  });

  it("a linha abre o detalhe por um link de verdade, alcancavel por teclado", async () => {
    logarComo("COORDENADOR");
    renderWithProviders(<OcorrenciasListPage />, ["/ocorrencias"]);

    expect(await screen.findByRole("link", { name: "Estudante 01" })).toHaveAttribute("href", "/ocorrencias/o1");
  });
});

describe("Encerrar ocorrencia", () => {
  beforeEach(() => {
    logarComo("DIRETOR");
    const original = vi.mocked(fetch).getMockImplementation();
    if (!original) throw new Error("fetch simulado ausente");
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (/\/ocorrencias\/o1$/.test(url) && !init?.method) {
        const corpo = (await (await original(input, init)).json()) as { data: object };
        return new Response(JSON.stringify({ data: { ...corpo.data, status: "RESOLVIDA" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      return original(input, init);
    });
  });

  function renderizar() {
    return renderWithProviders(
      <>
        <Routes>
          <Route path="/ocorrencias/:id" element={<DetalheOcorrenciaPage />} />
        </Routes>
        <Aviso />
      </>,
      ["/ocorrencias/o1"]
    );
  }

  const chamouStatus = () => vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/ocorrencias/o1/status"));

  it("pede confirmacao e, ao cancelar, nao muda o status", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(await screen.findByRole("button", { name: "Encerrar" }));
    const dialogo = await screen.findByRole("dialog");
    await user.click(within(dialogo).getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(chamouStatus()).toBe(false);
  });

  it("depois de confirmar, muda o status e avisa", async () => {
    const user = userEvent.setup();
    renderizar();

    await user.click(await screen.findByRole("button", { name: "Encerrar" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Encerrar" }));

    expect(await screen.findByText("Status atualizado.")).toBeInTheDocument();
    expect(chamouStatus()).toBe(true);
  });
});

describe("Providencias no detalhe", () => {
  it("mostra a situacao em palavras e, sem mudanca de status, avisa que ainda nao houve providencia", async () => {
    logarComo("PROFESSOR");
    renderWithProviders(
      <Routes>
        <Route path="/ocorrencias/:id" element={<DetalheOcorrenciaPage />} />
      </Routes>,
      ["/ocorrencias/o1"]
    );

    expect(await screen.findByText("A coordenação está analisando.")).toBeInTheDocument();
    expect(screen.getByText(/Ainda não houve providência/)).toBeInTheDocument();
  });
});

describe("Quem registrou a ocorrencia", () => {
  it("nao ve os botoes quando outra pessoa precisa tratar", async () => {
    logarComo("VICE_COORDENADOR");
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (/\/ocorrencias\/o1$/.test(String(input)) && !init?.method) {
        const corpo = (await (await original(input, init)).json()) as { data: object };
        return new Response(JSON.stringify({ data: { ...corpo.data, autorImpedido: true } }), { status: 200 });
      }
      return original(input, init);
    });
    renderWithProviders(
      <Routes>
        <Route path="/ocorrencias/:id" element={<DetalheOcorrenciaPage />} />
      </Routes>,
      ["/ocorrencias/o1"]
    );

    expect(await screen.findByText(/Outra pessoa com a mesma função precisa tratá-la/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Marcar resolvida" })).not.toBeInTheDocument();
  });
});

describe("Ocorrencia com varios alunos", () => {
  const responsavel = (alunoId: string, aluno: string, cienciaEm: string | null) => ({
    alunoId,
    aluno,
    caminho: `/ciencia/o1/${alunoId}`,
    expiraEm: "2099-01-01T00:00:00.000Z",
    cienciaEm,
    responsavelNome: `Familia ${aluno}`,
    responsavelContato: "",
    responsavelEmail: ""
  });

  it("mostra cada aluno com o papel, a ciencia por responsavel e copia o link certo", async () => {
    logarComo("COORDENADOR");
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
      if (/\/ocorrencias\/o1$/.test(url) && !init?.method) {
        const corpo = (await (await original(input, init)).json()) as { data: object };
        return json({ ...corpo.data, envolvidos: [{ alunoId: "a1", papel: "AUTOR" }, { alunoId: "a2", papel: "VITIMA" }] });
      }
      if (url.endsWith("/ocorrencias/o1/ciencia")) {
        const lista = [responsavel("a1", "Estudante 01", "2026-05-21T10:00:00.000Z"), responsavel("a2", "Estudante 02", null)];
        return json({ ...lista[0], responsaveis: lista });
      }
      if (url.endsWith("/ciencia/compartilhamento")) return new Response(null, { status: 204 });
      return original(input, init);
    });
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/ocorrencias/:id" element={<DetalheOcorrenciaPage />} />
      </Routes>,
      ["/ocorrencias/o1"]
    );

    const lista = await screen.findByRole("list", { name: "Alunos envolvidos" });
    expect(within(lista).getByRole("link", { name: "Estudante 02" })).toHaveAttribute("href", "/alunos/a2");
    expect(within(lista).getByText("Vítima")).toBeInTheDocument();
    expect(await screen.findByText(/1 de 2 confirmaram/)).toBeInTheDocument();

    await user.click(screen.getByText("Estudante 02: sem confirmação"));
    await user.click(screen.getByRole("button", { name: "Copiar link" }));
    const envio = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith("/ciencia/compartilhamento"));
    expect(JSON.parse(String(envio?.[1]?.body))).toEqual({ canal: "copiar", alunoId: "a2" });
  });
});
