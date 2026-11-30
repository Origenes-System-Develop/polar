import request from "supertest";
import { describe, expect, it } from "vitest";
import { CATEGORIAS_OCORRENCIA } from "../../src/shared/domain.js";
import { buildTestContext, tokens } from "./helpers.js";

describe("Categorias de ocorrencia", () => {
  it("lista as ativas para qualquer perfil e exige sessao", async () => {
    const { app } = await buildTestContext();
    const auth = await tokens(app);
    await request(app).get("/api/categorias").expect(401);
    const resposta = await request(app).get("/api/categorias").set("Cookie", auth.professor).expect(200);
    expect((resposta.body.data as Array<{ nome: string }>).map((c) => c.nome)).toEqual([...CATEGORIAS_OCORRENCIA]);
  });

  it("aceita o que estiver na lista do banco e recusa categoria desativada, sem travar a edicao de quem ja a usa", async () => {
    const { app, db, ids } = await buildTestContext();
    const auth = await tokens(app);
    await db.transaction((state) => {
      state.categorias.push({ id: "propria", nome: "Categoria da escola", ativa: true, exigePapelAluno: false });
    });
    const registrar = (categoria: string, descricao: string) =>
      request(app)
        .post("/api/ocorrencias")
        .set("Cookie", auth.professor)
        .send({ alunoId: ids.aluno, categoria, prioridade: "BAIXA", bimestre: 1, descricao });
    const criada = await registrar("Categoria da escola", "Primeiro registro da lista propria.").expect(201);

    await db.transaction((state) => {
      state.categorias.find((c) => c.id === "propria")!.ativa = false;
    });
    const recusada = await registrar("Categoria da escola", "Segundo registro apos desativar.").expect(400);
    expect(recusada.body.error.code).toBe("VALIDATION_ERROR");

    const editar = (body: object) =>
      request(app).patch(`/api/ocorrencias/${criada.body.data.id}`).set("Cookie", auth.professor).send(body);
    await editar({ categoria: "Categoria da escola", local: "Sala 2" }).expect(200);
    await editar({ categoria: "Outra inventada" }).expect(400);
  });
});
