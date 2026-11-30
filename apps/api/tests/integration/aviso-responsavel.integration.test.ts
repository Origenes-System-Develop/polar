import request from "supertest";
import { describe, expect, it } from "vitest";
import type { MensagemEmail } from "../../src/shared/email.js";
import { buildTestContext, tokens } from "./helpers.js";

const descricao = "Aluno saiu da sala sem autorizacao durante a aula.";
const DIA = 24 * 60 * 60 * 1000;

async function contexto() {
  const enviados: MensagemEmail[] = [];
  const ctx = await buildTestContext({ enviarEmail: async (m) => void enviados.push(m), appUrl: "https://polar.test/" });
  const auth = await tokens(ctx.app);
  const registrar = async (prioridade: string, texto = descricao) =>
    (
      await request(ctx.app)
        .post("/api/ocorrencias")
        .set("Cookie", auth.professor)
        .send({ alunoId: ctx.ids.aluno, categoria: "Atraso", prioridade, bimestre: 1, descricao: texto })
        .expect(201)
    ).body.data.id as string;
  const ciencia = async (id: string) =>
    (await request(ctx.app).get(`/api/ocorrencias/${id}/ciencia`).set("Cookie", auth.coordenador).expect(200)).body.data as {
      caminho: string;
      expiraEm: string;
    };
  const ajustar = (rota: string, body: object, cookie = auth.adm) =>
    request(ctx.app).put(`/api/escola/${rota}`).set("Cookie", cookie).send(body);
  const aoResponsavel = () => enviados.filter((m) => m.para === "responsavel@pola.test");
  return { ...ctx, auth, enviados, registrar, ciencia, ajustar, aoResponsavel };
}

describe("Aviso ao responsavel", () => {
  it("o assunto nao leva o nome do aluno e o texto ao responsavel nao leva a categoria", async () => {
    const { registrar, enviados, aoResponsavel } = await contexto();
    await registrar("ALTA");
    for (const mensagem of enviados) {
      expect(mensagem.assunto).not.toContain("Estudante de teste");
    }
    expect(aoResponsavel()[0]?.texto).toContain("Estudante de teste");
    expect(aoResponsavel()[0]?.texto).not.toContain("Atraso");
    expect(enviados.find((m) => m.para === "coordenador@pola.test")?.texto).toContain("Atraso");
  });

  it("por padrao prioridade baixa nao avisa o responsavel, mas avisa a equipe", async () => {
    const { registrar, enviados, aoResponsavel, app, auth } = await contexto();
    const id = await registrar("BAIXA");
    expect(aoResponsavel()).toHaveLength(0);
    expect(enviados.map((m) => m.para).sort()).toEqual(["coordenador@pola.test", "diretor@pola.test"]);
    const avisos = await request(app).get(`/api/ocorrencias/${id}/notificacoes`).set("Cookie", auth.coordenador).expect(200);
    expect(avisos.body.data).toContainEqual(expect.objectContaining({ destinatario: "RESPONSAVEL", resultado: "NAO_ENVIADO" }));
  });

  it("a escola muda a prioridade minima e passa a mostrar a categoria", async () => {
    const { registrar, ajustar, ciencia, aoResponsavel, app, auth } = await contexto();
    await ajustar("aviso-responsavel", { prioridadeMinima: "BAIXA", mostrarCategoria: true }, auth.diretor).expect(403);
    await ajustar("aviso-responsavel", { prioridadeMinima: "BAIXA", mostrarCategoria: true }).expect(200);
    const id = await registrar("BAIXA");
    expect(aoResponsavel()[0]?.texto).toContain("(categoria: Atraso)");
    const resumo = await request(app).get(`/api${(await ciencia(id)).caminho}`).expect(200);
    expect(resumo.body.data.categoria).toBe("Atraso");

    await ajustar("aviso-responsavel", { prioridadeMinima: "URGENTE", mostrarCategoria: false }).expect(200);
    await registrar("ALTA", "Outro relato para a prioridade alta.");
    expect(aoResponsavel()).toHaveLength(1);
  });
});

describe("Link de ciencia com validade", () => {
  it("vence em 30 dias (410) e um link novo volta a valer, invalidando o antigo (404)", async () => {
    const { registrar, ciencia, app, db, auth } = await contexto();
    const id = await registrar("ALTA");
    const antigo = await ciencia(id);
    const criada = (await db.read()).ocorrencias.find((o) => o.id === id)!;
    expect(Date.parse(antigo.expiraEm) - Date.parse(criada.criadoEm)).toBe(30 * DIA);

    await db.transaction((state) => {
      state.ocorrencias.find((o) => o.id === id)!.criadoEm = new Date(Date.now() - 31 * DIA).toISOString();
    });
    const vencido = (await ciencia(id)).caminho;
    const resposta = await request(app).get(`/api${vencido}`).expect(410);
    expect(resposta.body.error.code).toBe("LINK_VENCIDO");
    await request(app).post(`/api${vencido}`).expect(410);
    // O link montado antes da mudanca de data nao confere mais.
    await request(app).get(`/api${antigo.caminho}`).expect(404);

    const novo = await request(app).post(`/api/ocorrencias/${id}/ciencia/novo-link`).set("Cookie", auth.coordenador).expect(200);
    expect(novo.body.data.caminho).not.toBe(vencido);
    await request(app).get(`/api${vencido}`).expect(404);
    await request(app).post(`/api${novo.body.data.caminho}`).expect(200);

    const outro = await request(app).post(`/api/ocorrencias/${id}/ciencia/novo-link`).set("Cookie", auth.diretor).expect(200);
    await request(app).get(`/api${novo.body.data.caminho}`).expect(404);
    await request(app).get(`/api${outro.body.data.caminho}`).expect(200);
    const auditoria = await request(app).get("/api/auditoria?acao=CIENCIA_LINK_RENOVADO").set("Cookie", auth.adm).expect(200);
    expect(auditoria.body.total).toBe(2);
  });
});

describe("Dados da escola para a privacidade", () => {
  const dados = {
    controlador: "Secretaria da Educacao",
    encarregadoNome: "Pessoa Encarregada",
    encarregadoEmail: "encarregado@escola.test",
    baseLegal: "Execucao de politicas publicas",
    canalAtendimento: "Secretaria da escola",
    controladorContato: ""
  };

  it("o ADM informa, qualquer visitante le e a auditoria guarda so os campos mudados", async () => {
    const { app, auth, ajustar, registrar, ciencia } = await contexto();
    await ajustar("privacidade", dados, auth.coordenador).expect(403);
    await ajustar("privacidade", { ...dados, encarregadoEmail: "nao-e-email" }).expect(400);
    await ajustar("privacidade", dados).expect(200);

    const publico = await request(app).get("/api/publico/escola").expect(200);
    expect(publico.body.data.privacidade).toEqual(dados);
    const resumo = await request(app).get(`/api${(await ciencia(await registrar("ALTA"))).caminho}`).expect(200);
    expect(resumo.body.data.encarregadoEmail).toBe(dados.encarregadoEmail);

    const auditoria = await request(app).get("/api/auditoria?acao=PRIVACIDADE_DEFINIDA").set("Cookie", auth.adm).expect(200);
    expect(auditoria.body.data[0].metadata.campos).toHaveLength(5);
    expect(JSON.stringify(auditoria.body)).not.toContain("Pessoa Encarregada");
  });
});

describe("Aviso de dados identificaveis", () => {
  it("avisa sobre CPF, telefone e saude, e grava com a confirmacao", async () => {
    const { app, auth, ids } = await contexto();
    const corpo = { alunoId: ids.aluno, categoria: "Atraso", prioridade: "BAIXA", bimestre: 1 };
    const enviar = (extra: object) =>
      request(app).post("/api/ocorrencias").set("Cookie", auth.professor).send({ ...corpo, ...extra });

    const cpf = await enviar({ descricao: "O responsavel informou o CPF 123.456.789-09 na saida." }).expect(422);
    expect(cpf.body.error).toMatchObject({ code: "CONTEUDO_INADEQUADO", details: { dadosPessoais: ["CPF"], sugestao: null } });
    expect(cpf.body.error.message).toContain("dado pessoal");
    const telefone = await enviar({ descricao: "Chegou atrasado de novo hoje.", testemunhas: "Mae, (11) 90000-0000" }).expect(422);
    expect(telefone.body.error.details.dadosPessoais).toEqual(["telefone"]);

    const texto = "Trouxe atestado com o diagnóstico hoje cedo.";
    await enviar({ descricao: texto }).expect(422);
    await enviar({ descricao: texto, confirmarModeracao: true }).expect(201);
    const auditoria = await request(app).get("/api/auditoria?acao=MODERACAO_CONFIRMADA").set("Cookie", auth.adm).expect(200);
    expect(auditoria.body.data[0].metadata).toEqual({ termos: [], dadosPessoais: ["diagnostico", "atestado"] });
  });
});

describe("Exportacao sem texto livre", () => {
  it("o relatorio nao leva descricao; a completa e so da direcao e do ADM, e fica anotada", async () => {
    const { app, auth, registrar } = await contexto();
    await registrar("ALTA");
    const relatorio = await request(app).get("/api/relatorios/ocorrencias").set("Cookie", auth.coordenador).expect(200);
    expect(relatorio.body.data.total).toBe(1);
    expect(JSON.stringify(relatorio.body)).not.toContain(descricao);
    expect(relatorio.body.data.ocorrencias[0]).toMatchObject({ aluno: "Estudante de teste", categoria: "Atraso" });

    const exportar = (cookie: string) =>
      request(app).post("/api/relatorios/exportacoes").set("Cookie", cookie).send({ formato: "csv", completa: true });
    await exportar(auth.coordenador).expect(403);
    const completa = await exportar(auth.diretor).expect(200);
    expect(completa.body.data[0].descricao).toBe(descricao);
    const auditoria = await request(app).get("/api/auditoria?acao=RELATORIO_EXPORTADO").set("Cookie", auth.adm).expect(200);
    expect(auditoria.body.total).toBe(1);
    expect(auditoria.body.data[0].metadata.completa).toBe(true);
  });
});

describe("Categorias da escola", () => {
  it("o ADM cria e desativa; a lista do formulario acompanha", async () => {
    const { app, auth, ids } = await contexto();
    const criar = (nome: string, cookie = auth.adm) => request(app).post("/api/categorias").set("Cookie", cookie).send({ nome });
    await criar("Uso de patinete", auth.diretor).expect(403);
    await criar("atraso").expect(409);
    const nova = (await criar("Uso de patinete").expect(201)).body.data.id as string;
    const ativas = async () =>
      ((await request(app).get("/api/categorias").set("Cookie", auth.professor).expect(200)).body.data as Array<{ nome: string }>).map((c) => c.nome);
    expect((await ativas()).at(-1)).toBe("Uso de patinete");

    await request(app).patch(`/api/categorias/${nova}`).set("Cookie", auth.adm).send({ ativa: false }).expect(200);
    expect(await ativas()).not.toContain("Uso de patinete");
    const todas = await request(app).get("/api/categorias/todas").set("Cookie", auth.adm).expect(200);
    expect(todas.body.data).toContainEqual({ id: nova, nome: "Uso de patinete", ativa: false, exigePapelAluno: false });
    await request(app).get("/api/categorias/todas").set("Cookie", auth.professor).expect(403);
    await request(app)
      .post("/api/ocorrencias")
      .set("Cookie", auth.professor)
      .send({ alunoId: ids.aluno, categoria: "Uso de patinete", prioridade: "BAIXA", bimestre: 1, descricao })
      .expect(400);
    await request(app).patch("/api/categorias/nao-existe").set("Cookie", auth.adm).send({ ativa: true }).expect(404);
  });

  it("nao deixa a escola sem categoria ativa", async () => {
    const { app, auth, db } = await contexto();
    await db.transaction((state) => {
      state.categorias = [{ id: "unica", nome: "Atraso", ativa: true, exigePapelAluno: false }];
    });
    await request(app).patch("/api/categorias/unica").set("Cookie", auth.adm).send({ ativa: false }).expect(409);
  });
});
