import request from "supertest";
import { describe, expect, it } from "vitest";
import type { MensagemEmail } from "../../src/shared/email.js";
import { buildTestContext, tokens } from "./helpers.js";

const descricao = "Houve uma discussao entre os alunos no intervalo.";

// Contexto com quantos alunos o teste pedir, cada um com um responsavel que recebe e-mail.
async function contexto(quantos: number) {
  const enviadas: MensagemEmail[] = [];
  const ctx = await buildTestContext({
    appUrl: "https://polar.test",
    enviarEmail: async (mensagem) => {
      enviadas.push(mensagem);
    }
  });
  const auth = await tokens(ctx.app);
  const alunos: Array<{ id: string; nome: string; email: string }> = [];
  for (let i = 1; i <= quantos; i++) {
    const email = `responsavel${i}@familia.test`;
    const nome = `Envolvido Numero ${String(i).padStart(2, "0")}`;
    const criado = await request(ctx.app)
      .post("/api/alunos")
      .set("Cookie", auth.adm)
      .send({ nome, matricula: `MULTI-${i}`, turmaId: ctx.ids.turma, responsavelNome: `Familia ${i}`, responsavelEmail: email })
      .expect(201);
    alunos.push({ id: criado.body.data.id as string, nome, email });
  }
  const lista = (papeis: string[] = []) => alunos.map((a, i) => ({ alunoId: a.id, papel: papeis[i] ?? "ENVOLVIDO" }));
  const registrar = (extra: object) =>
    request(ctx.app)
      .post("/api/ocorrencias")
      .set("Cookie", auth.professor)
      .send({ categoria: "Atraso", prioridade: "ALTA", bimestre: 1, descricao, ...extra });
  return { ...ctx, auth, alunos, lista, registrar, enviadas };
}

describe("Ocorrencia com varios alunos", () => {
  it("exige o papel de cada um quando ha mais de um e recusa aluno repetido ou invalido", async () => {
    const { registrar, lista, alunos } = await contexto(3);
    const semPapel = await registrar({ envolvidos: [{ alunoId: alunos[0]!.id, papel: "AUTOR" }, { alunoId: alunos[1]!.id }] }).expect(400);
    expect(semPapel.body.error.message).toContain("papel de cada um");
    await registrar({ envolvidos: lista(["AUTOR", "NAO_INFORMADO"]) }).expect(400);
    await registrar({ envolvidos: [{ alunoId: alunos[0]!.id, papel: "AUTOR" }, { alunoId: alunos[0]!.id, papel: "VITIMA" }] }).expect(400);
    await registrar({ envolvidos: [{ alunoId: "nao-existe", papel: "AUTOR" }] }).expect(400);
    await registrar({ envolvidos: [] }).expect(400);
    await registrar({}).expect(400);
    // Um aluno so continua como antes: o papel e opcional.
    await registrar({ envolvidos: [{ alunoId: alunos[2]!.id }] }).expect(201);
  });

  it("registra muitos alunos num so registro e avisa cada responsavel so sobre o proprio aluno", async () => {
    const { app, auth, registrar, lista, alunos, enviadas, ids } = await contexto(23);
    const criada = (await registrar({ envolvidos: lista(["AUTOR", "VITIMA"]) }).expect(201)).body.data;
    expect(criada.envolvidos).toHaveLength(23);
    expect(criada.alunoId).toBe(alunos[0]!.id);

    for (const aluno of alunos) {
      const doResponsavel = enviadas.filter((m) => m.para === aluno.email);
      expect(doResponsavel).toHaveLength(1);
      expect(doResponsavel[0]!.texto).toContain(aluno.nome);
      for (const outro of alunos) if (outro.id !== aluno.id) expect(doResponsavel[0]!.texto).not.toContain(outro.nome);
    }
    const equipe = enviadas.find((m) => m.para === "coordenador@pola.test")!;
    expect(equipe.texto).toContain("- Envolvido Numero 01 (autor)");
    expect(equipe.texto).toContain("- Envolvido Numero 23 (envolvido)");

    const avisos = (await request(app).get(`/api/ocorrencias/${criada.id}/notificacoes`).set("Cookie", auth.coordenador).expect(200)).body.data;
    expect(avisos.filter((n: { destinatario: string }) => n.destinatario === "RESPONSAVEL")).toHaveLength(23);
    expect(avisos.every((n: { resultado: string }) => n.resultado === "ENVIADO")).toBe(true);

    // Cada link mostra so o proprio aluno e confirma so a ciencia dele.
    const ciencia = (await request(app).get(`/api/ocorrencias/${criada.id}/ciencia`).set("Cookie", auth.coordenador).expect(200)).body.data;
    expect(ciencia.responsaveis).toHaveLength(23);
    expect(new Set(ciencia.responsaveis.map((r: { caminho: string }) => r.caminho)).size).toBe(23);
    const doDecimo = ciencia.responsaveis[9];
    const resumo = await request(app).post(`/api${doDecimo.caminho}`).expect(200);
    expect(resumo.body.data.aluno).toBe(alunos[9]!.nome);
    expect(JSON.stringify(resumo.body)).not.toContain(alunos[0]!.nome);
    const depois = (await request(app).get(`/api/ocorrencias/${criada.id}`).set("Cookie", auth.diretor).expect(200)).body.data;
    expect(depois.envolvidos.filter((e: { cienciaEm: string | null }) => e.cienciaEm).map((e: { alunoId: string }) => e.alunoId)).toEqual([alunos[9]!.id]);

    // Link novo de um responsavel nao derruba o dos outros.
    await request(app).post(`/api/ocorrencias/${criada.id}/ciencia/novo-link`).set("Cookie", auth.coordenador).send({ alunoId: alunos[1]!.id }).expect(200);
    await request(app).get(`/api${ciencia.responsaveis[1].caminho}`).expect(404);
    await request(app).get(`/api${ciencia.responsaveis[2].caminho}`).expect(200);
    await request(app).post(`/api/ocorrencias/${criada.id}/ciencia/novo-link`).set("Cookie", auth.coordenador).send({ alunoId: ids.aluno }).expect(404);

    // Aparece na ficha de cada aluno, e o resumo conta uma ocorrencia.
    const fichas = (await request(app).get("/api/alunos").set("Cookie", auth.coordenador).expect(200)).body.data;
    expect(fichas.filter((a: { totalOcorrencias: number }) => a.totalOcorrencias === 1)).toHaveLength(23);
    const painel = (await request(app).get("/api/dashboard").set("Cookie", auth.coordenador).expect(200)).body.data;
    expect(painel.totalOcorrencias).toBe(1);
    const relatorio = (await request(app).get("/api/relatorios/ocorrencias").set("Cookie", auth.coordenador).expect(200)).body.data;
    expect(relatorio.total).toBe(1);
    expect(relatorio.ocorrencias).toHaveLength(23);
    expect(relatorio.ocorrencias[1]).toMatchObject({ aluno: alunos[1]!.nome, papelAluno: "VITIMA" });
    expect(relatorio.byTurma.map((t: { total: number }) => t.total)).toEqual([1]);

    // A exportacao dos dados de um aluno nao nomeia os outros.
    const exportado = (await request(app).get(`/api/lgpd/alunos/${alunos[1]!.id}/exportacao`).set("Cookie", auth.diretor).expect(200)).body.data;
    expect(exportado.ocorrencias[0]).toMatchObject({ papelDoAluno: "VITIMA", outrosAlunosEnvolvidos: 22 });
    expect(exportado.ocorrencias[0].avisos.filter((a: { destinatario: string }) => a.destinatario === "RESPONSAVEL")).toHaveLength(1);
    expect(JSON.stringify(exportado)).not.toContain(alunos[0]!.nome);
  });

  it("o autor inclui e retira alunos; quem entra tem o responsavel avisado e quem sai perde o link", async () => {
    const { app, db, auth, registrar, lista, alunos, enviadas } = await contexto(3);
    const um = (await registrar({ alunoId: alunos[0]!.id }).expect(201)).body.data.id as string;
    const caminho = async () =>
      (await request(app).get(`/api/ocorrencias/${um}/ciencia`).set("Cookie", auth.coordenador).expect(200)).body.data.responsaveis as Array<{ caminho: string }>;
    const [primeiro] = await caminho();
    const editar = (corpo: object) => request(app).patch(`/api/ocorrencias/${um}`).set("Cookie", auth.professor).send(corpo);

    // Com dois, o papel dos dois passa a ser obrigatorio.
    await editar({ envolvidos: [{ alunoId: alunos[0]!.id }, { alunoId: alunos[1]!.id, papel: "VITIMA" }] }).expect(400);
    enviadas.length = 0;
    await editar({ envolvidos: lista(["AUTOR", "VITIMA", "ENVOLVIDO"]) }).expect(200);
    expect(enviadas.map((m) => m.para).sort()).toEqual([alunos[1]!.email, alunos[2]!.email]);
    await editar({ papelAluno: "AUTOR" }).expect(400);

    enviadas.length = 0;
    await editar({ envolvidos: [{ alunoId: alunos[1]!.id, papel: "VITIMA" }] }).expect(200);
    expect(enviadas).toHaveLength(0);
    await request(app).get(`/api${primeiro!.caminho}`).expect(404);
    expect(await caminho()).toHaveLength(1);

    const historico = (await request(app).get(`/api/ocorrencias/${um}/historico`).set("Cookie", auth.professor).expect(200)).body.data;
    expect(historico.at(-1).acao).toBe("Ocorrencia editada pelo autor (alunos envolvidos alterados)");
    const auditoria = (await db.read()).auditLogs.filter((l) => l.acao === "OCORRENCIA_ATUALIZADA");
    expect(auditoria[0]!.metadata).toMatchObject({ alunosIncluidos: [alunos[1]!.id, alunos[2]!.id] });
    expect(auditoria[1]!.metadata).toMatchObject({ alunosRetirados: [alunos[0]!.id, alunos[2]!.id] });
  });
});
