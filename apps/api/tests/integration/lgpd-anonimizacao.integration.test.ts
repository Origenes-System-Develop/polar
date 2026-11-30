import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestContext, tokens } from "./helpers.js";

const descricao = "Aluno discutiu com o colega Fulano de Tal no intervalo.";

describe("LGPD: apagar dados pessoais do aluno", () => {
  it("so o ADM apaga, so de aluno desativado, e o relato some mas a ocorrencia continua contando", async () => {
    const { app, ids } = await buildTestContext();
    const auth = await tokens(app);
    const criada = await request(app)
      .post("/api/ocorrencias")
      .set("Cookie", auth.professor)
      .send({ alunoId: ids.aluno, categoria: "Atraso", prioridade: "ALTA", bimestre: 1, descricao, testemunhas: "Fulano" })
      .expect(201);

    await request(app).post(`/api/alunos/${ids.aluno}/anonimizar`).set("Cookie", auth.diretor).expect(403);
    // Aluno ativo: precisa desativar antes.
    await request(app).post(`/api/alunos/${ids.aluno}/anonimizar`).set("Cookie", auth.adm).expect(409);

    await request(app).delete(`/api/alunos/${ids.aluno}`).set("Cookie", auth.adm).expect(200);
    const res = await request(app).post(`/api/alunos/${ids.aluno}/anonimizar`).set("Cookie", auth.adm).expect(200);
    expect(res.body.data).toMatchObject({ nome: "Aluno anonimizado", responsavelNome: "", responsavelEmail: "", responsavelContato: "" });
    expect(res.body.data.matricula).toMatch(/^ANON-/);

    const ocorrencia = await request(app).get(`/api/ocorrencias/${criada.body.data.id}`).set("Cookie", auth.coordenador).expect(200);
    expect(ocorrencia.body.data.descricao).not.toContain("Fulano");
    expect(ocorrencia.body.data.testemunhas).toBe("");
    expect(ocorrencia.body.data).toMatchObject({ categoria: "Atraso", prioridade: "ALTA" });
  });

  it("apaga tambem observacoes do historico, justificativas, mencoes em outros textos e conta as linhas", async () => {
    const { app, db, ids } = await buildTestContext();
    const auth = await tokens(app);
    const outroAluno = await request(app)
      .post("/api/alunos")
      .set("Cookie", auth.adm)
      .send({ nome: "Colega de teste", matricula: "2026002", turmaId: ids.turma })
      .expect(201);
    const registrar = async (alunoId: string, extra: object) =>
      (
        await request(app)
          .post("/api/ocorrencias")
          .set("Cookie", auth.professor)
          .send({ alunoId, categoria: "Atraso", prioridade: "BAIXA", bimestre: 1, descricao, ...extra })
          .expect(201)
      ).body.data.id as string;
    const dele = await registrar(ids.aluno, {});
    const doColega = await registrar(outroAluno.body.data.id, {
      descricao: "Chegou atrasado junto com ESTUDANTE DE TESTE (2026001).",
      testemunhas: "estudante  de téste"
    });
    await request(app)
      .patch(`/api/ocorrencias/${dele}/status`)
      .set("Cookie", auth.coordenador)
      .send({ status: "EM_ANALISE", observacao: "Liguei para a familia do Estudante de teste." })
      .expect(200);
    // Falta guardada de quando o sistema as lancava: a anonimizacao continua apagando a justificativa.
    await db.transaction((state) => {
      state.faltas.push({ id: "falta-antiga", alunoId: ids.aluno, data: "2026-03-10", justificativa: "Consulta medica", registradaPorId: ids.professor, criadoEm: new Date().toISOString() });
    });

    await request(app).delete(`/api/alunos/${ids.aluno}`).set("Cookie", auth.adm).expect(200);
    await request(app).post(`/api/alunos/${ids.aluno}/anonimizar`).set("Cookie", auth.adm).expect(200);

    const estado = await db.read();
    const texto = JSON.stringify({ ...estado, usuarios: [] }).toLowerCase();
    expect(texto).not.toContain("estudante de teste");
    expect(texto).not.toContain("2026001");
    expect(texto).not.toContain("consulta medica");
    const colega = estado.ocorrencias.find((o) => o.id === doColega);
    expect(colega?.descricao).toBe("Chegou atrasado junto com [aluno anonimizado] ([aluno anonimizado]).");
    expect(colega?.testemunhas).toBe("[aluno anonimizado]");
    expect(estado.ocorrenciaHistorico.filter((h) => h.ocorrenciaId === dele).map((h) => h.observacao)).toContain(
      "[Texto removido: dados pessoais apagados conforme a LGPD.]"
    );
    expect(estado.auditLogs.find((l) => l.acao === "ALUNO_ANONIMIZADO")?.metadata).toEqual({
      ocorrencias: 1,
      historico: 1,
      faltas: 1,
      outrasOcorrencias: 1,
      auditoria: 0,
      solicitacoes: 0
    });
  });

  it("prazo de guarda: anonimiza so quem esta desativado ha mais tempo que o prazo", async () => {
    const { app, db, ids } = await buildTestContext();
    const auth = await tokens(app);
    await request(app).delete(`/api/alunos/${ids.aluno}`).set("Cookie", auth.adm).expect(200);

    // Desativado agora: dentro do prazo, nada muda.
    const dentro = await request(app).post("/api/alunos/anonimizar-inativos").set("Cookie", auth.adm).send({ anos: 1 }).expect(200);
    expect(dentro.body.data.anonimizados).toBe(0);
    await request(app).post("/api/alunos/anonimizar-inativos").set("Cookie", auth.adm).send({ anos: 0 }).expect(400);
    await request(app).post("/api/alunos/anonimizar-inativos").set("Cookie", auth.coordenador).send({ anos: 1 }).expect(403);

    // Desativado ha 3 anos: passa do prazo de 2 e e anonimizado.
    await db.transaction((state) => {
      const aluno = state.alunos.find((a) => a.id === ids.aluno)!;
      aluno.atualizadoEm = new Date(Date.now() - 3 * 365 * 24 * 3600 * 1000).toISOString();
    });
    const fora = await request(app).post("/api/alunos/anonimizar-inativos").set("Cookie", auth.adm).send({ anos: 2 }).expect(200);
    expect(fora.body.data.anonimizados).toBe(1);
    const aluno = await request(app).get(`/api/alunos/${ids.aluno}`).set("Cookie", auth.adm).expect(200);
    expect(aluno.body.data.nome).toBe("Aluno anonimizado");
  });
});
