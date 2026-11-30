import request from "supertest";
import { describe, expect, it } from "vitest";
import type { MensagemEmail } from "../../src/shared/email.js";
import { buildTestContext, tokens } from "./helpers.js";

const descricao = "Aluno discutiu em voz alta durante a aula de hoje.";

async function contexto() {
  const enviadas: MensagemEmail[] = [];
  const ctx = await buildTestContext({
    enviarEmail: async (mensagem) => {
      enviadas.push(mensagem);
    }
  });
  const auth = await tokens(ctx.app);
  const registrar = async () =>
    (
      await request(ctx.app)
        .post("/api/ocorrencias")
        .set("Cookie", auth.professor)
        .send({ alunoId: ctx.ids.aluno, categoria: "Atraso", prioridade: "BAIXA", bimestre: 1, descricao, papelAluno: "AUTOR" })
        .expect(201)
    ).body.data.id as string;
  return { ...ctx, auth, registrar, enviadas };
}

describe("Pedido do titular pela pagina publica", () => {
  const pedido = {
    tipo: "ACESSO",
    solicitante: "Maria Responsavel",
    vinculo: "mae",
    contato: "maria@familia.test",
    alunoInformado: "Estudante de teste",
    detalhes: "Quero ver os registros."
  };

  it("entra sem login, avisa direcao e ADM sem dado pessoal e a equipe responde", async () => {
    const { app, db, auth, enviadas, ids } = await contexto();
    const criado = await request(app).post("/api/publico/solicitacoes").send(pedido).expect(201);
    expect(Object.keys(criado.body.data).sort()).toEqual(["prazoEm", "protocolo"]);
    expect(enviadas.map((m) => m.para).sort()).toEqual(["adm@pola.test", "diretor@pola.test"]);
    for (const m of enviadas) expect(m.texto + m.assunto).not.toMatch(/Maria|maria@|Estudante/);

    const lista = (await request(app).get("/api/lgpd/solicitacoes").set("Cookie", auth.diretor).expect(200)).body.data;
    expect(lista[0]).toMatchObject({ ...pedido, alunoId: null, criadoPorId: null, situacao: "ABERTA" });
    const log = (await db.read()).auditLogs.find((l) => l.acao === "SOLICITACAO_REGISTRADA")!;
    expect(log).toMatchObject({ usuarioId: null, metadata: { ator: "titular" } });
    expect(JSON.stringify(log)).not.toContain("Maria");

    await request(app)
      .patch(`/api/lgpd/solicitacoes/${lista[0].id}`)
      .set("Cookie", auth.diretor)
      .send({ situacao: "ABERTA", resposta: "", alunoId: "nao-existe" })
      .expect(400);
    const ligado = await request(app)
      .patch(`/api/lgpd/solicitacoes/${lista[0].id}`)
      .set("Cookie", auth.diretor)
      .send({ situacao: "ATENDIDA", resposta: "Entregue na secretaria.", alunoId: ids.aluno })
      .expect(200);
    expect(ligado.body.data.alunoId).toBe(ids.aluno);

    // Apagados os dados do aluno, o pedido fica sem nome, contato e texto.
    await request(app).delete(`/api/alunos/${ids.aluno}`).set("Cookie", auth.adm).expect(200);
    await request(app).post(`/api/alunos/${ids.aluno}/anonimizar`).set("Cookie", auth.adm).expect(200);
    expect((await db.read()).solicitacoes[0]).toMatchObject({ solicitante: "[removido]", contato: "", alunoInformado: "", detalhes: "" });
  });

  it("recusa dados incompletos, ignora robos e limita os pedidos por endereco", async () => {
    const { app, db } = await contexto();
    const enviar = (corpo: object) => request(app).post("/api/publico/solicitacoes").send(corpo);
    await enviar({ ...pedido, contato: "" }).expect(400);
    await enviar({ ...pedido, tipo: "OUTRO" }).expect(400);
    await enviar({ ...pedido, site: "http://spam.test" }).expect(201);
    expect((await db.read()).solicitacoes).toHaveLength(0);
    await enviar(pedido).expect(201);
    await enviar(pedido).expect(201);
    await enviar(pedido).expect(429);
  });
});

describe("Retificacao e resumo para a Conviva", () => {
  it("coordenacao e direcao retificam o que ja saiu de registrada, sem mudar o status", async () => {
    const { app, auth, registrar } = await contexto();
    const id = await registrar();
    const retificar = (cookie: string, texto = "Onde se le patio, leia-se quadra.") =>
      request(app).post(`/api/ocorrencias/${id}/retificacoes`).set("Cookie", cookie).send({ texto });

    await retificar(auth.coordenador).expect(409);
    await request(app).patch(`/api/ocorrencias/${id}/status`).set("Cookie", auth.coordenador).send({ status: "EM_ANALISE" }).expect(200);
    await retificar(auth.professor).expect(403);
    await retificar(auth.adm).expect(403);
    await retificar(auth.coordenador, "curto").expect(400);
    await retificar(auth.diretor).expect(201);

    const detalhe = (await request(app).get(`/api/ocorrencias/${id}`).set("Cookie", auth.diretor).expect(200)).body.data;
    expect(detalhe).toMatchObject({ status: "EM_ANALISE", descricao });
    const historico = (await request(app).get(`/api/ocorrencias/${id}/historico`).set("Cookie", auth.diretor).expect(200)).body.data;
    expect(historico.at(-1)).toMatchObject({ acao: "Retificacao do registro", status: "EM_ANALISE", observacao: "Onde se le patio, leia-se quadra." });
  });

  it("o resumo sai sem nomes e so leva o relato se for pedido", async () => {
    const { app, db, auth, registrar } = await contexto();
    const id = await registrar();
    const resumo = (cookie: string, corpo: object) => request(app).post(`/api/ocorrencias/${id}/resumo-conviva`).set("Cookie", cookie).send(corpo);

    await resumo(auth.professor, {}).expect(403);
    const sem = (await resumo(auth.coordenador, {}).expect(200)).body.data.texto as string;
    expect(sem).toContain("Categoria: Atraso");
    expect(sem).toContain("Alunos envolvidos: 1 (autor: 1)");
    expect(sem).not.toContain("Estudante de teste");
    expect(sem).not.toContain(descricao);
    const com = (await resumo(auth.diretor, { comRelato: true }).expect(200)).body.data.texto as string;
    expect(com).toContain(descricao);
    const logs = (await db.read()).auditLogs.filter((l) => l.acao === "RESUMO_CONVIVA_COPIADO");
    expect(logs.map((l) => l.metadata.comRelato)).toEqual([false, true]);
  });
});

describe("Consentimento, contato do controlador e relatorio por papel", () => {
  it("o consentimento vem desligado; ligado, o ADM registra e revoga", async () => {
    const { app, auth, ids } = await contexto();
    const url = `/api/alunos/${ids.aluno}/consentimento`;
    await request(app).post(url).set("Cookie", auth.adm).expect(400);
    const configurar = (corpo: object, cookie = auth.adm) => request(app).put("/api/escola/consentimento").set("Cookie", cookie).send(corpo);
    await configurar({ exigido: true, termo: "curto" }).expect(400);
    await configurar({ exigido: true, termo: "Autorizo o registro de ocorrencias." }, auth.diretor).expect(403);
    await configurar({ exigido: true, termo: "Autorizo o registro de ocorrencias." }).expect(200);

    await request(app).post(url).set("Cookie", auth.coordenador).expect(403);
    const dado = await request(app).post(url).set("Cookie", auth.adm).expect(200);
    expect(dado.body.data).toMatchObject({ consentimentoPorId: ids.adm, consentimentoTermo: "Autorizo o registro de ocorrencias." });
    const exportado = await request(app).get(`/api/lgpd/alunos/${ids.aluno}/exportacao`).set("Cookie", auth.diretor).expect(200);
    expect(exportado.body.data.consentimento.termo).toBe("Autorizo o registro de ocorrencias.");
    const revogado = await request(app).delete(url).set("Cookie", auth.adm).expect(200);
    expect(revogado.body.data.consentimentoEm).toBeNull();
  });

  it("publica o contato do controlador e soma os papeis no relatorio", async () => {
    const { app, auth, registrar } = await contexto();
    await request(app)
      .put("/api/escola/privacidade")
      .set("Cookie", auth.adm)
      .send({ controlador: "Secretaria", encarregadoNome: "", encarregadoEmail: "", baseLegal: "", canalAtendimento: "", controladorContato: "controlador@rede.test" })
      .expect(200);
    const publico = await request(app).get("/api/publico/escola").expect(200);
    expect(publico.body.data.privacidade.controladorContato).toBe("controlador@rede.test");
    await registrar();
    const relatorio = await request(app).get("/api/relatorios/ocorrencias").set("Cookie", auth.coordenador).expect(200);
    expect(relatorio.body.data.byPapel).toEqual({ AUTOR: 1 });
  });
});
