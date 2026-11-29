import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestContext, SENHAS_TESTE, login, tokens } from "./helpers.js";

interface Registro {
  acao: string;
  usuarioId: string | null;
  usuarioNome: string | null;
  entidade: string;
  entidadeId: string | null;
  metadata: Record<string, unknown>;
  criadoEm: string;
}

async function contexto() {
  const ctx = await buildTestContext();
  const auth = await tokens(ctx.app);
  const consultar = async (query: Record<string, string | number> = {}) =>
    (await request(ctx.app).get("/api/auditoria").query(query).set("Cookie", auth.adm).expect(200)).body as {
      data: Registro[];
      total: number;
      pagina: number;
      limite: number;
    };
  const registrar = async () =>
    (
      await request(ctx.app)
        .post("/api/ocorrencias")
        .set("Cookie", auth.professor)
        .send({ alunoId: ctx.ids.aluno, categoria: "Atraso", prioridade: "BAIXA", bimestre: 1, descricao: "Chegou atrasado na aula." })
        .expect(201)
    ).body.data.id as string;
  return { ...ctx, auth, consultar, registrar };
}

describe("Consulta da auditoria", () => {
  it("filtra, pagina do mais novo para o mais antigo e traz o nome de quem fez", async () => {
    const { consultar, ids, registrar } = await contexto();
    await registrar();

    const tudo = await consultar();
    expect(tudo.total).toBe(tudo.data.length);
    expect(tudo.data.map((r) => r.criadoEm)).toEqual([...tudo.data.map((r) => r.criadoEm)].sort().reverse());

    const logins = await consultar({ acao: "LOGIN_SUCESSO", limite: 1, pagina: 2 });
    expect(logins).toMatchObject({ total: 4, limite: 1, pagina: 2 });
    expect(logins.data).toHaveLength(1);

    const doProfessor = await consultar({ usuarioId: ids.professor, entidade: "ocorrencias" });
    expect(doProfessor.data.map((r) => [r.acao, r.usuarioNome])).toEqual([["OCORRENCIA_CRIADA", "Professor"]]);

    expect((await consultar({ de: "2000-01-01", ate: "2000-12-31" })).total).toBe(0);
    expect((await consultar({ de: "2000-01-01" })).total).toBe(tudo.total);
  });

  it("recusa quem nao e ADM e parametros fora do formato", async () => {
    const { app, auth } = await contexto();
    for (const cookie of [auth.professor, auth.coordenador, auth.diretor]) {
      await request(app).get("/api/auditoria").set("Cookie", cookie).expect(403);
    }
    for (const query of ["limite=201", "pagina=0", "de=29/11/2026"]) {
      await request(app).get(`/api/auditoria?${query}`).set("Cookie", auth.adm).expect(400);
    }
  });
});

describe("Leituras, exportacoes e compartilhamentos", () => {
  it("anota a consulta de ocorrencia uma vez por pessoa e hora", async () => {
    const { app, auth, consultar, registrar, db } = await contexto();
    const id = await registrar();
    const abrir = (cookie: string) => request(app).get(`/api/ocorrencias/${id}`).set("Cookie", cookie).expect(200);
    await abrir(auth.coordenador);
    await abrir(auth.coordenador);
    await abrir(auth.diretor);

    const anotadas = async () => (await consultar({ acao: "OCORRENCIA_CONSULTADA", entidadeId: id })).total;
    expect(await anotadas()).toBe(2);

    // Passada uma hora, a mesma pessoa gera um registro novo.
    await db.transaction((state) => {
      for (const log of state.auditLogs) {
        if (log.acao === "OCORRENCIA_CONSULTADA") log.criadoEm = new Date(Date.now() - 61 * 60 * 1000).toISOString();
      }
    });
    await abrir(auth.coordenador);
    expect(await anotadas()).toBe(3);
  });

  it("consulta recusada nao entra na auditoria", async () => {
    const { app, consultar } = await contexto();
    const auth = await tokens(app);
    await request(app).get("/api/ocorrencias/00000000-0000-0000-0000-000000000000").set("Cookie", auth.coordenador).expect(404);
    expect((await consultar({ acao: "OCORRENCIA_CONSULTADA" })).total).toBe(0);
  });

  it("anota ficha do aluno e relatorios", async () => {
    const { app, auth, ids, consultar } = await contexto();
    await request(app).get(`/api/alunos/${ids.aluno}`).set("Cookie", auth.professor).expect(200);
    await request(app).get(`/api/relatorios/alunos/${ids.aluno}`).set("Cookie", auth.coordenador).expect(200);
    await request(app).get("/api/relatorios/ocorrencias?bimestre=2").set("Cookie", auth.diretor).expect(200);

    expect((await consultar({ acao: "HISTORICO_ALUNO_CONSULTADO", entidadeId: ids.aluno })).total).toBe(2);
    expect((await consultar({ acao: "RELATORIO_CONSULTADO" })).data[0]).toMatchObject({ metadata: { bimestre: 2 }, usuarioNome: "Diretor" });
  });

  it("anota cada exportacao e exige permissao de relatorios", async () => {
    const { app, auth, consultar } = await contexto();
    const exportar = (cookie: string, body: object) => request(app).post("/api/relatorios/exportacoes").set("Cookie", cookie).send(body);
    await exportar(auth.coordenador, { formato: "csv", filtros: { bimestre: 1 } }).expect(204);
    await exportar(auth.coordenador, { formato: "pdf" }).expect(204);
    await exportar(auth.coordenador, { formato: "docx" }).expect(400);
    await exportar(auth.professor, { formato: "csv" }).expect(403);

    const registros = (await consultar({ acao: "RELATORIO_EXPORTADO" })).data;
    expect(registros.map((r) => r.metadata)).toEqual(
      expect.arrayContaining([
        { formato: "csv", filtros: { bimestre: 1 }, completa: false },
        { formato: "pdf", filtros: {}, completa: false }
      ])
    );
    expect(registros).toHaveLength(2);
  });

  it("anota o compartilhamento do link, so para quem ve a ocorrencia", async () => {
    const { app, auth, registrar, consultar } = await contexto();
    const id = await registrar();
    const compartilhar = (cookie: string, canal: string) =>
      request(app).post(`/api/ocorrencias/${id}/ciencia/compartilhamento`).set("Cookie", cookie).send({ canal });
    await compartilhar(auth.coordenador, "whatsapp").expect(204);
    await compartilhar(auth.coordenador, "copiar").expect(204);
    await compartilhar(auth.coordenador, "email").expect(400);
    await request(app)
      .post("/api/usuarios")
      .set("Cookie", auth.adm)
      .send({ nome: "Outro Professor", email: "outro@pola.test", papel: "PROFESSOR", senha: "SenhaForte123" })
      .expect(201);
    const provisorio = await login(app, "outro@pola.test", "SenhaForte123");
    const troca = await request(app)
      .post("/api/auth/alterar-senha")
      .set("Cookie", provisorio)
      .send({ senhaAtual: "SenhaForte123", novaSenha: "SenhaForte456" })
      .expect(200);
    await compartilhar(troca.headers["set-cookie"]![0]!.split(";")[0]!, "copiar").expect(403);

    expect((await consultar({ acao: "CIENCIA_LINK_COMPARTILHADO" })).data.map((r) => r.metadata.canal).sort()).toEqual(["copiar", "whatsapp"]);
  });

  it("anota a moderacao confirmada com os termos e sem o texto", async () => {
    const { app, auth, ids, consultar } = await contexto();
    const corpo = {
      alunoId: ids.aluno,
      categoria: "Desrespeito",
      prioridade: "BAIXA",
      bimestre: 1,
      descricao: "O aluno chamou o colega de babaca na quadra."
    };
    await request(app).post("/api/ocorrencias").set("Cookie", auth.professor).send(corpo).expect(422);
    expect((await consultar({ acao: "MODERACAO_CONFIRMADA" })).total).toBe(0);
    await request(app).post("/api/ocorrencias").set("Cookie", auth.professor).send({ ...corpo, confirmarModeracao: true }).expect(201);

    const [registro] = (await consultar({ acao: "MODERACAO_CONFIRMADA" })).data;
    expect(registro?.metadata).toEqual({ termos: ["babaca"] });
    expect(JSON.stringify(registro)).not.toContain("quadra");
  });

  it("anota a saida", async () => {
    const { app, ids, consultar } = await contexto();
    const professor = await login(app, "professor@pola.test", SENHAS_TESTE.professor);
    await request(app).post("/api/auth/sair").set("Cookie", professor).expect(204);
    expect((await consultar({ acao: "LOGOUT" })).data[0]).toMatchObject({ usuarioId: ids.professor });
  });
});

describe("Prazo de guarda da auditoria", () => {
  it("so o ADM define, de 1 a 50 anos ou sem prazo", async () => {
    const { app, auth } = await contexto();
    const definir = (cookie: string, anos: unknown) =>
      request(app).put("/api/escola/prazo-auditoria").set("Cookie", cookie).send({ anos });
    const prazo = async () => (await request(app).get("/api/escola").set("Cookie", auth.adm).expect(200)).body.data.prazoAuditoriaAnos;

    expect(await prazo()).toBeNull();
    await definir(auth.diretor, 5).expect(403);
    await definir(auth.adm, 0).expect(400);
    await definir(auth.adm, 51).expect(400);
    await definir(auth.adm, 5).expect(200);
    expect(await prazo()).toBe(5);
    await definir(auth.adm, null).expect(200);
    expect(await prazo()).toBeNull();
  });
});
