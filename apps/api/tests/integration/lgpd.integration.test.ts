import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import type { MensagemEmail } from "../../src/shared/email.js";
import { buildTestContext, testConfig, tokens } from "./helpers.js";

const descricao = "Estudante de teste discutiu com Colega Alheio e com o Professor.";

async function contexto() {
  const enviados: MensagemEmail[] = [];
  const ctx = await buildTestContext({ enviarEmail: async (m) => void enviados.push(m) });
  const auth = await tokens(ctx.app);
  return { ...ctx, auth, enviados };
}

const pedido = { tipo: "ACESSO", solicitante: "Responsavel de teste", vinculo: "mae", recebidaEm: "2026-11-01" };

describe("Solicitacoes de titulares", () => {
  it("so direcao e ADM; o prazo e de 15 dias e a conclusao exige resposta", async () => {
    const { app, auth, ids } = await contexto();
    const criar = (cookie: string, body: object) => request(app).post("/api/lgpd/solicitacoes").set("Cookie", cookie).send(body);
    for (const cookie of [auth.professor, auth.coordenador]) await criar(cookie, pedido).expect(403);
    await criar(auth.diretor, { ...pedido, tipo: "QUALQUER" }).expect(400);
    await criar(auth.diretor, { ...pedido, recebidaEm: "2999-01-01" }).expect(400);
    await criar(auth.diretor, { ...pedido, alunoId: "nao-existe" }).expect(400);

    const criada = (await criar(auth.diretor, { ...pedido, alunoId: ids.aluno }).expect(201)).body.data;
    expect(criada).toMatchObject({ prazoEm: "2026-11-16", situacao: "ABERTA", concluidaEm: null });

    const mudar = (body: object) => request(app).patch(`/api/lgpd/solicitacoes/${criada.id}`).set("Cookie", auth.adm).send(body);
    await mudar({ situacao: "NEGADA" }).expect(400);
    const atendida = await mudar({ situacao: "ATENDIDA", resposta: "Arquivo entregue na secretaria." }).expect(200);
    expect(atendida.body.data).toMatchObject({ situacao: "ATENDIDA", responsavelId: ids.adm });
    expect(atendida.body.data.concluidaEm).toBeTruthy();
    await request(app).patch("/api/lgpd/solicitacoes/nao-existe").set("Cookie", auth.adm).send({ situacao: "ABERTA" }).expect(404);
  });

  it("filtra por situacao e mostra as abertas que vencem em ate 3 dias", async () => {
    const { app, auth } = await contexto();
    const hoje = new Date();
    const dia = (atras: number) => new Date(hoje.getTime() - atras * 86_400_000).toISOString().slice(0, 10);
    for (const atras of [20, 13, 2]) {
      await request(app).post("/api/lgpd/solicitacoes").set("Cookie", auth.diretor).send({ ...pedido, recebidaEm: dia(atras) }).expect(201);
    }
    const listar = async (query: string) =>
      (await request(app).get(`/api/lgpd/solicitacoes${query}`).set("Cookie", auth.diretor).expect(200)).body.data as Array<{ recebidaEm: string }>;
    expect(await listar("")).toHaveLength(3);
    expect((await listar("?vencendo=1")).map((s) => s.recebidaEm)).toEqual([dia(13), dia(20)]);
    expect(await listar("?situacao=ATENDIDA")).toEqual([]);
  });

  it("a anonimizacao do aluno tira o nome de quem pediu e mantem o registro", async () => {
    const { app, db, auth, ids } = await contexto();
    await request(app).post("/api/lgpd/solicitacoes").set("Cookie", auth.diretor).send({ ...pedido, alunoId: ids.aluno }).expect(201);
    await request(app).delete(`/api/alunos/${ids.aluno}`).set("Cookie", auth.adm).expect(200);
    await request(app).post(`/api/alunos/${ids.aluno}/anonimizar`).set("Cookie", auth.adm).expect(200);
    const [salva] = (await db.read()).solicitacoes;
    expect(salva).toMatchObject({ solicitante: "[removido]", tipo: "ACESSO" });
  });
});

describe("Exportar os dados de um aluno", () => {
  it("leva tudo do aluno, troca os nomes de terceiros e anota na auditoria", async () => {
    const { app, db, auth, ids } = await contexto();
    await request(app)
      .post("/api/alunos")
      .set("Cookie", auth.adm)
      .send({ nome: "Colega Alheio", matricula: "2026009", turmaId: ids.turma })
      .expect(201);
    const criada = await request(app)
      .post("/api/ocorrencias")
      .set("Cookie", auth.professor)
      .send({ alunoId: ids.aluno, categoria: "Atraso", prioridade: "BAIXA", bimestre: 1, descricao, testemunhas: "Fulano" })
      .expect(201);
    await request(app)
      .patch(`/api/ocorrencias/${criada.body.data.id}/status`)
      .set("Cookie", auth.coordenador)
      .send({ status: "EM_ANALISE", observacao: "Colega Alheio confirmou." })
      .expect(200);
    // Falta guardada de quando o sistema as lancava: continua no direito de acesso do titular.
    await db.transaction((state) => {
      state.faltas.push({ id: "falta-antiga", alunoId: ids.aluno, data: "2026-03-10", justificativa: "Consulta", registradaPorId: ids.professor, criadoEm: new Date().toISOString() });
    });

    const exportar = (cookie: string) => request(app).get(`/api/lgpd/alunos/${ids.aluno}/exportacao`).set("Cookie", cookie);
    await exportar(auth.coordenador).expect(403);
    const { data } = (await exportar(auth.diretor).expect(200)).body;

    expect(data.aluno).toMatchObject({ nome: "Estudante de teste", responsavelNome: "Responsavel de teste" });
    expect(data.ocorrencias[0].descricao).toBe("Estudante de teste discutiu com [terceiro] e com o [terceiro].");
    expect(data.ocorrencias[0].testemunhas).toBe("[terceiro]");
    expect(data.ocorrencias[0].historico.map((h: { observacao: string }) => h.observacao)).toContain("[terceiro] confirmou.");
    expect(data.ocorrencias[0].historico[0].perfilDeQuemFez).toBe("PROFESSOR");
    expect(data.faltas).toEqual([{ data: "2026-03-10", justificativa: "Consulta" }]);
    for (const nome of ["Colega Alheio", "Fulano", "Coordenador"]) expect(JSON.stringify(data)).not.toContain(nome);
    expect((await db.read()).auditLogs.filter((l) => l.acao === "ALUNO_DADOS_EXPORTADOS")).toHaveLength(1);
    await request(app).get("/api/lgpd/alunos/nao-existe/exportacao").set("Cookie", auth.diretor).expect(404);
  });
});

describe("Incidentes e emergencia", () => {
  const incidente = { conhecidoEm: "2026-11-20", naturezaDados: "Nomes de alunos", titulares: "Alunos de uma turma" };

  it("registra e atualiza com os itens do art. 48; coordenacao nao ve", async () => {
    const { app, auth } = await contexto();
    await request(app).get("/api/lgpd/incidentes").set("Cookie", auth.coordenador).expect(403);
    await request(app).post("/api/lgpd/incidentes").set("Cookie", auth.diretor).send({ conhecidoEm: "2026-11-20" }).expect(400);
    const criado = (await request(app).post("/api/lgpd/incidentes").set("Cookie", auth.diretor).send(incidente).expect(201)).body.data;
    expect(criado).toMatchObject({ comunicadoAnpdEm: null, riscos: "" });
    await request(app)
      .put(`/api/lgpd/incidentes/${criado.id}`)
      .set("Cookie", auth.adm)
      .send({ ...incidente, comunicadoAnpdEm: "2026-11-22", comunicadoPor: "Direcao" })
      .expect(200);
    const lista = await request(app).get("/api/lgpd/incidentes").set("Cookie", auth.adm).expect(200);
    expect(lista.body.data[0]).toMatchObject({ comunicadoAnpdEm: "2026-11-22", comunicadoPor: "Direcao" });
  });

  it("o ADM encerra todas as sessoes, inclusive a propria", async () => {
    const { app, auth } = await contexto();
    await request(app).post("/api/usuarios/encerrar-sessoes").set("Cookie", auth.diretor).expect(403);
    const resposta = await request(app).post("/api/usuarios/encerrar-sessoes").set("Cookie", auth.adm).expect(200);
    expect(resposta.body.data.contas).toBe(4);
    for (const cookie of Object.values(auth)) await request(app).get("/api/auth/me").set("Cookie", cookie).expect(401);
  });
});

describe("Tarefa do prazo de guarda", () => {
  const segredo = "segredo-do-agendador-de-teste";

  async function comTarefa() {
    const base = await contexto();
    const app = await createApp({
      config: { ...testConfig, cronSecret: segredo },
      database: base.db,
      enviarEmail: async (m) => void base.enviados.push(m)
    });
    const rodar = (autorizacao?: string) => {
      const req = request(app).get("/api/tarefas/prazo-de-guarda");
      return autorizacao ? req.set("Authorization", autorizacao) : req;
    };
    return { ...base, rodar };
  }

  it("nao existe sem CRON_SECRET e recusa segredo errado", async () => {
    const semSegredo = await contexto();
    await request(semSegredo.app).get("/api/tarefas/prazo-de-guarda").set("Authorization", `Bearer ${segredo}`).expect(404);
    const { rodar } = await comTarefa();
    await rodar().expect(401);
    await rodar("Bearer errado").expect(401);
  });

  it("sem prazo nao apaga; com prazo apaga o vencido, anota como sistema e avisa o ADM", async () => {
    const { app, db, auth, ids, enviados, rodar } = await comTarefa();
    await request(app).delete(`/api/alunos/${ids.aluno}`).set("Cookie", auth.adm).expect(200);
    await db.transaction((state) => {
      state.alunos[0]!.atualizadoEm = new Date(Date.now() - 3 * 365 * 86_400_000).toISOString();
    });
    expect((await rodar(`Bearer ${segredo}`).expect(200)).body.data).toEqual({ anos: null, anonimizados: 0 });

    await request(app).put("/api/escola/prazo-guarda").set("Cookie", auth.diretor).send({ anos: 2 }).expect(403);
    await request(app).put("/api/escola/prazo-guarda").set("Cookie", auth.adm).send({ anos: 2 }).expect(200);
    expect((await rodar(`Bearer ${segredo}`).expect(200)).body.data).toEqual({ anos: 2, anonimizados: 1 });
    expect((await rodar(`Bearer ${segredo}`).expect(200)).body.data).toEqual({ anos: 2, anonimizados: 0 });

    const log = (await db.read()).auditLogs.find((l) => l.acao === "ALUNO_ANONIMIZADO");
    expect(log).toMatchObject({ usuarioId: null, metadata: { ator: "sistema" } });
    expect(enviados.map((m) => m.para)).toEqual(["adm@pola.test"]);
    expect(enviados[0]?.texto).not.toContain("Estudante de teste");
  });
});
