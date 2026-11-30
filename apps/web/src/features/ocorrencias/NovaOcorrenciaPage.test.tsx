import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { DICA_DESCRICAO, NovaOcorrenciaPage } from "./NovaOcorrenciaPage";

describe("NovaOcorrenciaPage", () => {
  it("valida campos obrigatorios", async () => {
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);

    await userEvent.click(screen.getByRole("button", { name: /registrar/i }));

    expect(await screen.findByText("Selecione um aluno.")).toBeInTheDocument();
    expect(screen.getByText("Informe a categoria.")).toBeInTheDocument();
    expect(screen.getByText("Informe a prioridade.")).toBeInTheDocument();
    expect(screen.getByText("Informe o bimestre.")).toBeInTheDocument();
    expect(screen.getByText("Descreva a ocorrência com pelo menos 10 caracteres.")).toBeInTheDocument();
  });

  it("oferece todos os niveis de prioridade validos com texto visivel", () => {
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);

    const prioridade = screen.getByRole("group", { name: "Prioridade" });
    expect(prioridade).toBeInTheDocument();
    // Sem valor inicial: quem registra escolhe, para o dado nao nascer de um padrao nao conferido.
    expect(screen.queryByRole("radio", { checked: true })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Baixa" })).toHaveAttribute("value", "BAIXA");
    expect(screen.getByRole("radio", { name: "Média" })).toHaveAttribute("value", "MEDIA");
    expect(screen.getByRole("radio", { name: "Alta" })).toHaveAttribute("value", "ALTA");
    expect(screen.getByRole("radio", { name: "Urgente" })).toHaveAttribute("value", "URGENTE");
  });

  it("o bimestre tambem comeca sem escolha", () => {
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);

    expect(screen.getByRole("group", { name: "Bimestre" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "1º bimestre" })).not.toBeChecked();
  });

  it("a busca filtra a lista de alunos sem acento nem caixa", async () => {
    const user = userEvent.setup();
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);
    await screen.findByRole("option", { name: /Estudante 01/ });
    const antes = screen.getAllByRole("option").length;

    await user.type(screen.getByRole("combobox", { name: /Aluno/ }), "ESTUDANTE 01");

    expect(screen.getByRole("option", { name: /Estudante 01/ })).toBeInTheDocument();
    expect(screen.getAllByRole("option").length).toBeLessThan(antes);

    await user.clear(screen.getByRole("combobox", { name: /Aluno/ }));
    await user.type(screen.getByRole("combobox", { name: /Aluno/ }), "zzz");
    expect(screen.getByText("Nenhum aluno encontrado.")).toBeInTheDocument();
  });

  it("mostra a turma do aluno escolhido", async () => {
    const user = userEvent.setup();
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);
    await screen.findByRole("option", { name: /Estudante 01/ });
    await user.click(screen.getByRole("option", { name: /Estudante 01/ }));

    expect(screen.getByText(/^Turma:/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Trocar aluno" }));
    expect(screen.getByRole("combobox", { name: /Aluno/ })).toBeInTheDocument();
  });

  it("marca com asterisco o que e obrigatorio e deixa testemunhas de fora", () => {
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);

    for (const campo of ["Categoria", "Prioridade", "Bimestre"]) {
      expect(screen.getByRole("group", { name: new RegExp(`^${campo}`) }).querySelector(".ui-field__obrigatorio")).toBeInTheDocument();
    }
    expect(screen.getByLabelText(/^Local/)).toBeRequired();
    expect(screen.getByLabelText(/^Testemunhas/)).not.toBeRequired();
  });

  // Item 16 do relatorio do TCC: a unica orientacao era o placeholder, que some ao digitar.
  it("mantem a orientacao sobre dados sensiveis visivel com a descricao preenchida", async () => {
    const user = userEvent.setup();
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);

    const descricao = screen.getByLabelText(/^Descrição/);
    await user.type(descricao, "O aluno saiu da sala sem autorização.");

    expect(screen.getByText(DICA_DESCRICAO)).toBeVisible();
    expect(descricao).toHaveAccessibleDescription(DICA_DESCRICAO);
    expect(screen.getByLabelText(/^Testemunhas/)).toHaveAccessibleDescription("Use as iniciais ou a turma, não o nome completo.");
  });

  it("pede o papel do aluno nas categorias que a escola marcou e envia a escolha", async () => {
    const user = userEvent.setup();
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (/\/categorias$/.test(String(input))) {
        return new Response(JSON.stringify({ data: [{ id: "d", nome: "Discriminação", ativa: true, exigePapelAluno: true }] }), { status: 200 });
      }
      return original(input, init);
    });
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);
    await user.click(await screen.findByRole("option", { name: /Estudante 01/ }));
    // Opcional ate a categoria pedir: com "nao informado" disponivel e nada marcado.
    expect(screen.getByRole("radio", { name: "Não informado" })).not.toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Discriminação" }));
    expect(screen.queryByRole("radio", { name: "Não informado" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Média" }));
    await user.click(screen.getByRole("radio", { name: "2º bimestre" }));
    await user.type(screen.getByLabelText(/^Local/), "Pátio");
    await user.type(screen.getByLabelText(/^Descrição/), "Houve ofensa entre alunos no intervalo.");
    await user.click(screen.getByRole("button", { name: /registrar/i }));
    expect(await screen.findByText("Informe se o aluno foi autor, vítima ou envolvido.")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Vítima" }));
    await user.click(screen.getByRole("button", { name: /registrar/i }));
    const envio = vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(envio?.[1]?.body))).toMatchObject({ categoria: "Discriminação", envolvidos: [{ alunoId: "a1", papel: "VITIMA" }] });
  });

  it("aceita varios alunos e exige o papel de cada um antes de enviar", async () => {
    const user = userEvent.setup();
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);
    await user.click(await screen.findByRole("option", { name: /Estudante 01/ }));
    await user.click(screen.getByRole("button", { name: "Adicionar outro aluno" }));
    // Quem ja esta na lista nao aparece de novo na busca.
    expect(screen.queryByRole("option", { name: /Estudante 01/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: /Estudante 02/ }));
    await user.click(screen.getByRole("button", { name: "Fechar busca" }));

    expect(screen.getByText(/2 alunos na ocorrência\. Falta o papel de 2\./)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Não informado" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Atraso" }));
    await user.click(screen.getByRole("radio", { name: "Média" }));
    await user.click(screen.getByRole("radio", { name: "2º bimestre" }));
    await user.type(screen.getByLabelText(/^Local/), "Pátio");
    await user.type(screen.getByLabelText(/^Descrição/), "Chegaram atrasados depois do intervalo.");
    const primeiro = screen.getByRole("group", { name: /Papel de Estudante 01/ });
    await user.click(within(primeiro).getByRole("radio", { name: "Autor" }));
    await user.click(screen.getByRole("button", { name: "Registrar" }));
    expect(await screen.findByText("Informe o papel de Estudante 02.")).toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);

    await user.click(within(screen.getByRole("group", { name: /Papel de Estudante 02/ })).getByRole("radio", { name: "Vítima" }));
    await user.click(screen.getByRole("button", { name: "Registrar" }));
    const envio = vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(envio?.[1]?.body)).envolvidos).toEqual([
      { alunoId: "a1", papel: "AUTOR" },
      { alunoId: "a2", papel: "VITIMA" }
    ]);
  });

  it("retirar um aluno volta ao registro de um so", async () => {
    const user = userEvent.setup();
    renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);
    await user.click(await screen.findByRole("option", { name: /Estudante 01/ }));
    await user.click(screen.getByRole("button", { name: "Adicionar outro aluno" }));
    await user.click(screen.getByRole("option", { name: /Estudante 02/ }));
    await user.click(screen.getByRole("button", { name: "Retirar Estudante 01" }));

    expect(screen.getByRole("group", { name: "Papel do aluno no fato (opcional)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trocar aluno" })).toBeInTheDocument();
  });

  describe("moderacao da descricao", () => {
    const mensagem = "A descricao contem termos inadequados. Revise o texto ou confirme para registrar mesmo assim.";
    const original = "O aluno chamou o colega de idiota na aula.";
    const sugestao = "O aluno chamou o colega de [termo ofensivo] na aula.";

    function respostaModeracao(details: unknown) {
      return new Response(JSON.stringify({ error: { code: "CONTEUDO_INADEQUADO", message: mensagem, details } }), {
        status: 422,
        headers: { "Content-Type": "application/json" }
      });
    }

    async function preencherEEnviar(user: ReturnType<typeof userEvent.setup>, resposta: Response) {
      renderWithProviders(<NovaOcorrenciaPage />, ["/ocorrencias/nova"]);
      await screen.findByRole("option", { name: /Estudante 01/ });
      await user.click(screen.getByRole("option", { name: /Estudante 01/ }));
      await user.click(screen.getByRole("radio", { name: "Desrespeito" }));
      await user.click(screen.getByRole("radio", { name: "Média" }));
      await user.click(screen.getByRole("radio", { name: "2º bimestre" }));
      await user.type(screen.getByLabelText(/^Local/), "Sala de aula");
      await user.type(screen.getByLabelText(/^Descrição/), original);
      vi.mocked(fetch).mockResolvedValueOnce(resposta);
      await user.click(screen.getByRole("button", { name: /registrar/i }));
    }

    it("avisa e mostra a sugestao sem alterar o texto digitado", async () => {
      const user = userEvent.setup();
      await preencherEEnviar(user, respostaModeracao({ termos: ["idiota"], sugestao }));

      expect(await screen.findByText(mensagem)).toBeInTheDocument();
      expect(screen.getByText(sugestao)).toBeInTheDocument();
      expect(screen.getByLabelText(/^Descrição/)).toHaveValue(original);
    });

    it("so troca o texto depois do clique em Usar sugestao", async () => {
      const user = userEvent.setup();
      await preencherEEnviar(user, respostaModeracao({ termos: ["idiota"], sugestao }));
      await user.click(await screen.findByRole("button", { name: "Usar sugestão" }));

      expect(screen.getByLabelText(/^Descrição/)).toHaveValue(sugestao);
      expect(screen.queryByText(mensagem)).not.toBeInTheDocument();
    });

    it("reenvia com confirmarModeracao e o texto original ao manter o texto", async () => {
      const user = userEvent.setup();
      await preencherEEnviar(user, respostaModeracao({ termos: ["idiota"], sugestao }));
      await user.click(await screen.findByRole("button", { name: "Manter meu texto e registrar" }));

      const corpo = JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.body));
      expect(corpo).toMatchObject({ descricao: original, confirmarModeracao: true });
    });

    it("sem sugestao de texto, oferece so a orientacao e manter o texto", async () => {
      const user = userEvent.setup();
      await preencherEEnviar(user, respostaModeracao({ termos: ["puta"], sugestao: null }));

      expect(await screen.findByText(/sem repetir o termo ofensivo/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Usar sugestão" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Manter meu texto e registrar" })).toBeInTheDocument();
    });
  });
});
