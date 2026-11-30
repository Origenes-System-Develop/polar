import { describe, expect, it } from "vitest";
import type { LinhaRelatorio } from "../../services/domain";
import { ocorrenciasParaCsv } from "./csv";

const base: LinhaRelatorio = {
  id: "o1",
  alunoId: "a1",
  envolvidos: [{ alunoId: "a1", papel: "NAO_INFORMADO" }],
  aluno: "Estudante 01",
  turma: "8A",
  categoria: "Atraso",
  prioridade: "ALTA",
  bimestre: 2,
  descricao: "Chegou atrasado.",
  local: "Portao",
  testemunhas: "",
  status: "EM_ANALISE",
  criadoPorId: "u1",
  criadoEm: "2026-05-20T13:00:00.000Z",
  atualizadoEm: "2026-05-20T13:00:00.000Z"
};

describe("ocorrenciasParaCsv", () => {
  it("por padrao sai sem descricao, local e testemunhas", () => {
    const csv = ocorrenciasParaCsv([base]);
    const [cabecalho, linha] = csv.split("\r\n");
    expect(cabecalho).toBe("﻿Data;Registro;Aluno;Turma;Bimestre;Categoria;Papel do aluno;Prioridade;Status");
    expect(linha).toMatch(/;o1;Estudante 01;8A;2;Atraso;Não informado;Alta;Em análise$/);
    expect(csv).not.toContain("Chegou atrasado.");
    expect(csv).not.toContain("Portao");
  });

  it("na exportacao completa leva tambem o texto livre", () => {
    const [cabecalho, linha] = ocorrenciasParaCsv([base], true).split("\r\n");
    expect(cabecalho).toBe("﻿Data;Registro;Aluno;Turma;Bimestre;Categoria;Papel do aluno;Prioridade;Status;Descrição;Local;Testemunhas");
    expect(linha).toMatch(/;o1;Estudante 01;8A;2;Atraso;Não informado;Alta;Em análise;Chegou atrasado\.;Portao;$/);
  });

  it("escapa aspas, ponto e virgula e quebra de linha", () => {
    const csv = ocorrenciasParaCsv([{ ...base, descricao: 'Disse "chega"; saiu\nda sala' }], true);
    expect(csv).toContain(';"Disse ""chega""; saiu\nda sala";');
  });

  it("neutraliza texto que o Excel leria como formula", () => {
    const csv = ocorrenciasParaCsv([{ ...base, testemunhas: "=HYPERLINK(\"x\")" }], true);
    expect(csv).toContain(`;"'=HYPERLINK(""x"")"`);
  });
});
