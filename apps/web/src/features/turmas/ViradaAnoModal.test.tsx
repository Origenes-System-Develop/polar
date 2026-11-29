import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { ViradaAnoModal } from "./ViradaAnoModal";

const turmas = ["1A", "1B", "2A", "3A", "3B"].map((nome, i) => ({ id: `t${i}`, nome: `${nome} 2026`, anoLetivo: 2026, turno: "Manha", tipoEnsino: "REGULAR", ativa: i !== 4 }));
const antiga = { id: "t9", nome: "3A 2025", anoLetivo: 2025, turno: "Manha", tipoEnsino: "REGULAR", ativa: true };
const alunos = [{ id: "a1", nome: "Ana", matricula: "1", turmaId: "t0", ativo: true }];

function json(corpo: unknown): Response {
  return new Response(JSON.stringify({ data: corpo }), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("ViradaAnoModal", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(json(String(url).includes("/turmas") ? [...turmas, antiga] : alunos))));
  });

  it("parte do ano mais recente e lista todas as turmas dele, inclusive a inativa", async () => {
    renderWithProviders(<ViradaAnoModal open onClose={() => {}} onConcluida={() => {}} />);

    expect(await screen.findByText("5 turmas e 1 aluno seguem para 2027.")).toBeInTheDocument();
    expect(screen.getAllByLabelText(/^Nome da turma nova para /)).toHaveLength(5);
    expect(screen.getByDisplayValue("3B 2027")).toBeInTheDocument();
    expect(screen.getByText(/inativa/)).toBeInTheDocument();
  });

  // Auditoria de acessibilidade (item 18): os campos dividiam o id "nome-da-turma-nova".
  it("da a cada campo de turma nova um id e um rotulo proprios", async () => {
    renderWithProviders(<ViradaAnoModal open onClose={() => {}} onConcluida={() => {}} />);

    const campos = await screen.findAllByLabelText(/^Nome da turma nova para /);
    expect(new Set(campos.map((campo) => campo.id)).size).toBe(campos.length);
    expect(screen.getByLabelText("Nome da turma nova para 1A 2026")).toHaveValue("1A 2027");
    expect(screen.getByLabelText("Nome da turma nova para 3B 2026")).toHaveValue("3B 2027");
  });
});
