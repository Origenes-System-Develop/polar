import bcrypt from "bcryptjs";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { PapelUsuario } from "../../src/shared/domain.js";
import { buildTestContext, SENHAS_TESTE, tokens } from "./helpers.js";

const descricao = "Aluno discutiu em voz alta durante a aula de hoje.";
const DISCRIMINACAO = "Discriminação (racismo, homofobia etc.)";

// Contexto com uma conta a mais, do perfil pedido, ja autenticada.
async function contexto() {
  const ctx = await buildTestContext();
  const auth = await tokens(ctx.app);
  const criarConta = async (papel: PapelUsuario) => {
    const email = `${papel.toLowerCase()}@pola.test`;
    const senha = SENHAS_TESTE.professor;
    const senhaHash = await bcrypt.hash(senha, 10);
    await ctx.db.transaction((state) => {
      const modelo = state.usuarios[0]!;
      state.usuarios.push({ ...modelo, id: `conta-${papel}`, nome: papel, email, papel, senhaHash });
    });
    const login = await request(ctx.app).post("/api/auth/login").send({ email, senha }).expect(200);
    return (login.headers["set-cookie"] as unknown as string[])[0]!.split(";")[0]!;
  };
  const registrar = (cookie: string, extra: object = {}) =>
    request(ctx.app)
      .post("/api/ocorrencias")
      .set("Cookie", cookie)
      .send({ alunoId: ctx.ids.aluno, categoria: "Atraso", prioridade: "BAIXA", bimestre: 1, descricao, ...extra });
  const mudar = (cookie: string, id: string, status: string, observacao?: string) =>
    request(ctx.app).patch(`/api/ocorrencias/${id}/status`).set("Cookie", cookie).send({ status, observacao });
  return { ...ctx, auth, criarConta, registrar, mudar };
}

describe("Perfis funcionario e vices", () => {
  it("funcionario registra e ve so o que registrou; nao trata nem tira relatorio", async () => {
    const { app, auth, criarConta, registrar, mudar } = await contexto();
    const funcionario = await criarConta(PapelUsuario.FUNCIONARIO);
    await registrar(auth.professor).expect(201);
    const propria = (await registrar(funcionario, { categoria: "Briga" }).expect(201)).body.data.id as string;

    const lista = await request(app).get("/api/ocorrencias").set("Cookie", funcionario).expect(200);
    expect(lista.body.data.map((o: { id: string }) => o.id)).toEqual([propria]);
    await mudar(funcionario, propria, "EM_ANALISE").expect(403);
    await request(app).get("/api/relatorios/ocorrencias").set("Cookie", funcionario).expect(403);
    await request(app).get("/api/usuarios").set("Cookie", funcionario).expect(403);
  });

  it("os vices levam a ocorrencia ate o fim como o titular", async () => {
    const { auth, criarConta, registrar, mudar } = await contexto();
    const viceCoord = await criarConta(PapelUsuario.VICE_COORDENADOR);
    const viceDir = await criarConta(PapelUsuario.VICE_DIRETOR);
    const id = (await registrar(auth.professor).expect(201)).body.data.id as string;

    await mudar(viceDir, id, "EM_ANALISE").expect(403);
    await mudar(viceCoord, id, "EM_ANALISE").expect(200);
    await mudar(viceCoord, id, "RESOLVIDA").expect(200);
    await mudar(viceCoord, id, "ENCERRADA").expect(403);
    await mudar(viceDir, id, "EM_ANALISE", "Falta ouvir a familia.").expect(200);
    await mudar(auth.coordenador, id, "RESOLVIDA").expect(200);
    await mudar(viceDir, id, "ENCERRADA").expect(200);
  });

  it("quem registrou nao trata a propria quando ha outra conta da mesma funcao", async () => {
    const { app, auth, criarConta, registrar, mudar } = await contexto();
    const viceCoord = await criarConta(PapelUsuario.VICE_COORDENADOR);
    const id = (await registrar(auth.coordenador).expect(201)).body.data.id as string;

    const lida = await request(app).get(`/api/ocorrencias/${id}`).set("Cookie", auth.coordenador).expect(200);
    expect(lida.body.data.autorImpedido).toBe(true);
    const resumo = await request(app).get("/api/dashboard").set("Cookie", auth.coordenador).expect(200);
    expect(resumo.body.data.ocorrenciasImpedidasPorStatus).toEqual({ REGISTRADA: 1 });
    expect((await request(app).get(`/api/ocorrencias/${id}`).set("Cookie", viceCoord).expect(200)).body.data.autorImpedido).toBeUndefined();

    await mudar(auth.coordenador, id, "EM_ANALISE").expect(403);
    await mudar(viceCoord, id, "EM_ANALISE").expect(200);
  });

  it("sendo a unica conta da funcao, o autor trata e o historico marca", async () => {
    const { app, auth, registrar, mudar } = await contexto();
    const id = (await registrar(auth.coordenador).expect(201)).body.data.id as string;

    await mudar(auth.coordenador, id, "EM_ANALISE").expect(200);
    await mudar(auth.coordenador, id, "RESOLVIDA").expect(200);
    await mudar(auth.diretor, id, "ENCERRADA").expect(200);
    const historico = await request(app).get(`/api/ocorrencias/${id}/historico`).set("Cookie", auth.diretor).expect(200);
    expect(historico.body.data.map((h: { acao: string }) => h.acao).slice(1)).toEqual([
      "Status alterado de REGISTRADA para EM_ANALISE (por quem registrou)",
      "Status alterado de EM_ANALISE para RESOLVIDA (por quem registrou)",
      "Status alterado de RESOLVIDA para ENCERRADA"
    ]);
  });

  it("direcao que registrou nao encerra quando ha vice; conta desativada nao conta", async () => {
    const { auth, criarConta, registrar, mudar, db } = await contexto();
    const viceDir = await criarConta(PapelUsuario.VICE_DIRETOR);
    const id = (await registrar(auth.diretor).expect(201)).body.data.id as string;
    await mudar(auth.coordenador, id, "EM_ANALISE").expect(200);
    await mudar(auth.coordenador, id, "RESOLVIDA").expect(200);
    await mudar(auth.diretor, id, "ENCERRADA").expect(403);

    await db.transaction((state) => {
      state.usuarios.find((u) => u.id === `conta-${PapelUsuario.VICE_DIRETOR}`)!.ativo = false;
    });
    await mudar(viceDir, id, "ENCERRADA").expect(401);
    await mudar(auth.diretor, id, "ENCERRADA").expect(200);
  });
});

describe("Papel do aluno na ocorrencia", () => {
  it("e opcional nas categorias comuns e obrigatorio em discriminacao", async () => {
    const { app, auth, registrar } = await contexto();
    const comum = await registrar(auth.professor).expect(201);
    expect(comum.body.data.envolvidos[0].papel).toBe("NAO_INFORMADO");

    const recusada = await registrar(auth.professor, { categoria: DISCRIMINACAO }).expect(400);
    expect(recusada.body.error.code).toBe("VALIDATION_ERROR");
    await registrar(auth.professor, { categoria: DISCRIMINACAO, papelAluno: "NAO_INFORMADO" }).expect(400);
    await registrar(auth.professor, { categoria: DISCRIMINACAO, papelAluno: "OUTRO" }).expect(400);
    const aceita = await registrar(auth.professor, { categoria: DISCRIMINACAO, papelAluno: "VITIMA" }).expect(201);
    expect(aceita.body.data.envolvidos[0].papel).toBe("VITIMA");

    // Na edicao a regra vale para a categoria que vai ficar.
    const editar = (id: string, corpo: object) => request(app).patch(`/api/ocorrencias/${id}`).set("Cookie", auth.professor).send(corpo);
    await editar(comum.body.data.id, { categoria: DISCRIMINACAO }).expect(400);
    await editar(comum.body.data.id, { categoria: DISCRIMINACAO, papelAluno: "AUTOR" }).expect(200);
    await editar(aceita.body.data.id, { papelAluno: "NAO_INFORMADO" }).expect(400);
  });

  it("o ADM decide em quais categorias o papel e obrigatorio", async () => {
    const { app, auth, registrar } = await contexto();
    const todas = (await request(app).get("/api/categorias/todas").set("Cookie", auth.adm).expect(200)).body.data as Array<{ id: string; nome: string }>;
    const atraso = todas.find((c) => c.nome === "Atraso")!;
    const ajustar = (cookie: string, corpo: object) => request(app).patch(`/api/categorias/${encodeURIComponent(atraso.id)}`).set("Cookie", cookie).send(corpo);

    await ajustar(auth.coordenador, { exigePapelAluno: true }).expect(403);
    await ajustar(auth.adm, {}).expect(400);
    await ajustar(auth.adm, { exigePapelAluno: true, ativa: false }).expect(400);
    expect((await ajustar(auth.adm, { exigePapelAluno: true }).expect(200)).body.data.exigePapelAluno).toBe(true);
    await registrar(auth.professor).expect(400);
    await ajustar(auth.adm, { exigePapelAluno: false }).expect(200);
    await registrar(auth.professor).expect(201);
  });
});
