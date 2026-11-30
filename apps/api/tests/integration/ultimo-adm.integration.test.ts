import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestContext, cookieDe, login, tokens } from "./helpers.js";

// Item 8 do relatorio do TCC: o unico ADM desativava a propria conta e deixava o
// sistema sem administrador, recuperavel so pelo banco.
describe("ultimo administrador ativo", () => {
  it("o unico ADM nao desativa a propria conta (409) e continua entrando", async () => {
    const { app, ids } = await buildTestContext();
    const auth = await tokens(app);

    const resposta = await request(app)
      .patch(`/api/usuarios/${ids.adm}`)
      .set("Cookie", auth.adm)
      .send({ ativo: false })
      .expect(409);
    expect(resposta.body.error.code).toBe("CONFLICT");

    const lista = await request(app).get("/api/usuarios").set("Cookie", auth.adm).expect(200);
    const adm = (lista.body.data as Array<{ id: string; ativo: boolean }>).find((u) => u.id === ids.adm);
    expect(adm?.ativo).toBe(true);
  });

  it("o ultimo ADM nao troca o proprio papel (409)", async () => {
    const { app, ids } = await buildTestContext();
    const auth = await tokens(app);

    await request(app)
      .patch(`/api/usuarios/${ids.adm}`)
      .set("Cookie", auth.adm)
      .send({ papel: "DIRETOR" })
      .expect(409);
  });

  // Item 15 do relatorio: a auditoria guarda o identificador, nao o e-mail.
  it("USUARIO_CRIADO nao grava o e-mail na auditoria", async () => {
    const { app } = await buildTestContext();
    const auth = await tokens(app);

    const criado = await request(app)
      .post("/api/usuarios")
      .set("Cookie", auth.adm)
      .send({ nome: "Pessoa Auditada", email: "auditada@pola.test", papel: "PROFESSOR" })
      .expect(201);

    const auditoria = await request(app).get("/api/auditoria").set("Cookie", auth.adm).expect(200);
    const registro = (auditoria.body.data as Array<{ acao: string; entidadeId: string; metadata: Record<string, unknown> }>).find(
      (r) => r.acao === "USUARIO_CRIADO" && r.entidadeId === criado.body.data.id
    );
    expect(registro?.metadata).toEqual({ papel: "PROFESSOR" });
    expect(JSON.stringify(registro)).not.toContain("auditada@pola.test");
  });

  it("com dois ADMs ativos, desativar um deles funciona", async () => {
    const { app, ids } = await buildTestContext();
    const auth = await tokens(app);

    const criado = await request(app)
      .post("/api/usuarios")
      .set("Cookie", auth.adm)
      .send({ nome: "Segundo Admin", email: "adm2@pola.test", papel: "ADM" })
      .expect(201);
    const segundoId = criado.body.data.id as string;
    const provisorio = await login(app, "adm2@pola.test", criado.body.senhaTemporaria as string);
    const segundo = cookieDe(
      await request(app)
        .post("/api/auth/alterar-senha")
        .set("Cookie", provisorio)
        .send({ senhaAtual: criado.body.senhaTemporaria, novaSenha: "SegundoAdmin123" })
        .expect(200)
    );

    await request(app)
      .patch(`/api/usuarios/${ids.adm}`)
      .set("Cookie", auth.adm)
      .send({ ativo: false })
      .expect(200);

    // A sessao de quem se desativou cai na hora.
    await request(app).get("/api/usuarios").set("Cookie", auth.adm).expect(401);

    // Agora o segundo e o unico ativo: ele tambem nao pode sair.
    await request(app)
      .patch(`/api/usuarios/${segundoId}`)
      .set("Cookie", segundo)
      .send({ ativo: false })
      .expect(409);
  });
});
