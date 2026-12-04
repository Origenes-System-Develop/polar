import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../app/App";
import {
  createOcorrencia,
  getCienciaOcorrencia,
  getDashboardResumo,
  getRelatorioOcorrencias,
  listAlunos,
  listHistoricoOcorrencia,
  listOcorrencias,
  updateOcorrenciaStatus
} from "../../services/school.service";
import { loginRequest, storeUser } from "../auth/auth.service";
import { ROTEIRO } from "./roteiro";
import { DEMO_EMAIL, DEMO_SENHA, pedidoDaDemonstracao, usuarioDemo } from "./sessao";

const rede = vi.fn();

beforeEach(() => {
  localStorage.clear();
  rede.mockReset();
  rede.mockRejectedValue(new Error("a demonstracao nao pode chamar o servidor"));
  vi.stubGlobal("fetch", rede);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  window.history.pushState({}, "", "/");
});

afterEach(() => vi.unstubAllGlobals());

const novoCaso = {
  envolvidos: [{ alunoId: "a1", papel: "NAO_INFORMADO" as const }],
  categoria: "Atraso",
  prioridade: "MEDIA" as const,
  bimestre: 4,
  descricao: "Chegou depois do inicio da aula.",
  local: "Sala 12"
};

describe("conta demonstracao", () => {
  it("so o e-mail da demonstracao e quem entrou por ela sao respondidos no navegador", () => {
    const corpo = (email: string) => JSON.stringify({ email, senha: "x" });
    expect(pedidoDaDemonstracao("/auth/login", corpo(DEMO_EMAIL), null)).toBe(true);
    expect(pedidoDaDemonstracao("/auth/login", corpo("professor@escola.polar"), JSON.stringify(usuarioDemo("ADM")))).toBe(false);
    expect(pedidoDaDemonstracao("/ocorrencias", undefined, JSON.stringify({ id: "7f1c" }))).toBe(false);
    expect(pedidoDaDemonstracao("/ocorrencias", undefined, null)).toBe(false);
  });

  it("leva um caso do registro ao encerramento sem nenhuma chamada de rede", async () => {
    await expect(loginRequest(DEMO_EMAIL, "errada")).rejects.toMatchObject({ status: 401 });
    await loginRequest(DEMO_EMAIL, DEMO_SENHA);
    const antes = (await listOcorrencias()).length;
    const nova = await createOcorrencia(novoCaso);
    expect(await listOcorrencias()).toHaveLength(antes + 1);
    await expect(updateOcorrenciaStatus(nova.id, "EM_ANALISE")).rejects.toThrow(/perfil/);

    storeUser(usuarioDemo("COORDENADOR"));
    await expect(updateOcorrenciaStatus(nova.id, "RESOLVIDA")).rejects.toThrow(/pular/);
    await updateOcorrenciaStatus(nova.id, "EM_ANALISE");
    await updateOcorrenciaStatus(nova.id, "RESOLVIDA", "Conversa feita.");

    storeUser(usuarioDemo("DIRETOR"));
    await expect(updateOcorrenciaStatus(nova.id, "EM_ANALISE")).rejects.toThrow(/motivo/);
    await updateOcorrenciaStatus(nova.id, "ENCERRADA");

    expect(await listHistoricoOcorrencia(nova.id)).toHaveLength(4);
    expect((await getCienciaOcorrencia(nova.id)).responsavelContato).toBe("");
    expect((await getDashboardResumo()).ocorrenciasPorStatus.ENCERRADA).toBe(2);
    expect((await getRelatorioOcorrencias()).total).toBe(antes + 1);
    expect(await listAlunos()).toHaveLength(8);
    expect(rede).not.toHaveBeenCalled();
  });

  it("caminho desconhecido vira erro em vez de ir ao servidor", async () => {
    await loginRequest(DEMO_EMAIL, DEMO_SENHA);
    const { apiRequest } = await import("../../services/api");
    await expect(apiRequest("/qualquer-coisa")).rejects.toThrow(/demonstração/);
    expect(rede).not.toHaveBeenCalled();
  });

  it("entra pelo botao do login com o guia aberto e a faixa de aviso", async () => {
    // Na tela de entrada a escola publica ainda vem do servidor.
    rede.mockResolvedValue(new Response(JSON.stringify({ data: { nome: null } }), { status: 200 }));
    window.history.pushState({}, "", "/login");
    const { render } = await import("@testing-library/react");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Entrar na conta demonstração" }));
    expect(await screen.findByText("CONTA DEMONSTRAÇÃO")).toBeTruthy();
    expect(await screen.findByRole("dialog", { name: "Guia da demonstração" })).toBeTruthy();
    rede.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Começar" }));
    await waitFor(() => expect(screen.getByText(ROTEIRO[1]!.titulo)).toBeTruthy());
    expect(rede).not.toHaveBeenCalled();
  });

  it("o guia passa pelos quatro perfis", () => {
    expect(new Set(ROTEIRO.map((passo) => passo.perfil))).toEqual(new Set(["PROFESSOR", "COORDENADOR", "DIRETOR", "ADM"]));
  });
});
