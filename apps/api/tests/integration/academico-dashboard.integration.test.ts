import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestContext, tokens } from "./helpers.js";

describe("Dashboard", () => {
  // Notas e faltas sairam do sistema (decisao da escola): as tabelas ficam, as rotas nao.
  it("nao oferece mais as rotas de notas e faltas", async () => {
    const { app, ids } = await buildTestContext();
    const auth = await tokens(app);

    for (const recurso of ["notas", "faltas"]) {
      await request(app).post(`/api/${recurso}`).set("Cookie", auth.adm).send({ alunoId: ids.aluno }).expect(404);
      await request(app).get(`/api/${recurso}/alunos/${ids.aluno}`).set("Cookie", auth.adm).expect(404);
    }
  });

  it("retorna totais do dashboard por status, prioridade e categoria", async () => {
    const { app, ids } = await buildTestContext();
    const auth = await tokens(app);

    await request(app)
      .post("/api/ocorrencias")
      .set("Cookie", auth.professor)
      .send({
        alunoId: ids.aluno,
        bimestre: 1,
        categoria: "Atraso",
        prioridade: "BAIXA",
        descricao: "Aluno chegou atrasado apos o intervalo escolar."
      })
      .expect(201);

    const response = await request(app).get("/api/dashboard").set("Cookie", auth.coordenador).expect(200);
    expect(response.body.data.totalOcorrencias).toBe(1);
    expect(response.body.data.ocorrenciasPorStatus.REGISTRADA).toBe(1);
    expect(response.body.data.ocorrenciasPorPrioridade.BAIXA).toBe(1);
    expect(response.body.data.ocorrenciasPorCategoria.Atraso).toBe(1);
  });
});
