import { randomBytes } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { PapelUsuario } from "../../src/shared/domain.js";
import { buildTestContext, cookieDe, login, SENHAS_TESTE, testConfig, tokens } from "./helpers.js";

const senhaNova = randomBytes(12).toString("base64url");

async function contexto() {
  const ctx = await buildTestContext();
  const auth = await tokens(ctx.app);
  const quemSou = (cookie: string) => request(ctx.app).get("/api/auth/me").set("Cookie", cookie);
  const entrarProfessor = () => login(ctx.app, "professor@pola.test", SENHAS_TESTE.professor);
  return { ...ctx, auth, quemSou, entrarProfessor };
}

describe("Sessao em cookie", () => {
  it("em producao o cookie e Secure, HttpOnly, SameSite=Strict e vale so para a API", async () => {
    const { db } = await buildTestContext();
    const app = await createApp({ config: { ...testConfig, nodeEnv: "production" }, database: db, enviarEmail: null });

    const resposta = await request(app).post("/api/auth/login").send({ email: "adm@pola.test", senha: SENHAS_TESTE.adm }).expect(200);

    const cookie = resposta.headers["set-cookie"]?.[0] ?? "";
    for (const atributo of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/api", "Expires="]) expect(cookie).toContain(atributo);
    expect(resposta.body.token).toBeUndefined();
  });

  it("o token so vale pelo cookie: no cabecalho Authorization e recusado", async () => {
    const { app, auth } = await contexto();
    const token = auth.adm.split("=")[1];
    await request(app).get("/api/usuarios").set("Authorization", `Bearer ${token}`).expect(401);
    await request(app).get("/api/usuarios").set("Cookie", auth.adm).expect(200);
  });

  it("o token nao carrega nome, e-mail nem papel", async () => {
    const { auth } = await contexto();
    const corpo = JSON.parse(Buffer.from(auth.adm.split(".")[1]!, "base64url").toString("utf8")) as Record<string, unknown>;
    expect(Object.keys(corpo).sort()).toEqual(["exp", "iat", "id", "iss", "versao"]);
  });
});

describe("Revogacao de sessao", () => {
  it("desativar o usuario derruba a sessao aberta e apaga o cookie", async () => {
    const { app, auth, ids, quemSou } = await contexto();
    await request(app).patch(`/api/usuarios/${ids.professor}`).set("Cookie", auth.adm).send({ ativo: false }).expect(200);

    const resposta = await quemSou(auth.professor).expect(401);
    expect(resposta.headers["set-cookie"]?.[0]).toMatch(/^polar_sessao=;.*Expires=Thu, 01 Jan 1970/);
  });

  it("reativar nao ressuscita a sessao antiga", async () => {
    const { app, auth, ids, quemSou } = await contexto();
    await request(app).patch(`/api/usuarios/${ids.professor}`).set("Cookie", auth.adm).send({ ativo: false }).expect(200);
    await request(app).patch(`/api/usuarios/${ids.professor}`).set("Cookie", auth.adm).send({ ativo: true }).expect(200);
    await quemSou(auth.professor).expect(401);
  });

  it("trocar a senha derruba a sessao dos outros navegadores e mantem a nova", async () => {
    const { app, auth, quemSou, entrarProfessor } = await contexto();
    const outroNavegador = await entrarProfessor();

    const troca = await request(app)
      .post("/api/auth/alterar-senha")
      .set("Cookie", auth.professor)
      .send({ senhaAtual: SENHAS_TESTE.professor, novaSenha: senhaNova })
      .expect(200);

    await quemSou(outroNavegador).expect(401);
    await quemSou(auth.professor).expect(401);
    await quemSou(cookieDe(troca)).expect(200);
  });

  it("redefinir a senha derruba a sessao do alvo", async () => {
    const { app, auth, ids, quemSou } = await contexto();
    await request(app).post(`/api/usuarios/${ids.professor}/redefinir-senha`).set("Cookie", auth.diretor).expect(200);
    await quemSou(auth.professor).expect(401);
    await quemSou(auth.diretor).expect(200);
  });

  it("mudar o papel derruba a sessao; mudar so o nome nao", async () => {
    const { app, auth, ids, quemSou } = await contexto();
    const alterar = (body: object) => request(app).patch(`/api/usuarios/${ids.professor}`).set("Cookie", auth.adm).send(body).expect(200);

    await alterar({ nome: "Professor Renomeado" });
    const resposta = await quemSou(auth.professor).expect(200);
    expect(resposta.body.user.nome).toBe("Professor Renomeado");

    await alterar({ papel: PapelUsuario.COORDENADOR });
    await quemSou(auth.professor).expect(401);
  });

  it("o papel usado e o do banco, e nao o da hora do login", async () => {
    const { app, db, auth, ids } = await contexto();
    await request(app).get("/api/usuarios").set("Cookie", auth.professor).expect(403);
    await db.transaction((state) => {
      state.usuarios.find((u) => u.id === ids.professor)!.papel = PapelUsuario.ADM;
    });
    await request(app).get("/api/usuarios").set("Cookie", auth.professor).expect(200);
  });

  it("sair encerra no servidor todas as sessoes da conta e apaga o cookie", async () => {
    const { app, auth, quemSou, entrarProfessor } = await contexto();
    const outroNavegador = await entrarProfessor();

    const saida = await request(app).post("/api/auth/sair").set("Cookie", auth.professor).expect(204);
    expect(saida.headers["set-cookie"]?.[0]).toMatch(/^polar_sessao=;/);

    await quemSou(auth.professor).expect(401);
    await quemSou(outroNavegador).expect(401);
    await quemSou(auth.coordenador).expect(200);
    await quemSou(await entrarProfessor()).expect(200);
  });

  it("falha do banco responde 500 e nao apaga o cookie", async () => {
    const { db, auth, quemSou } = await contexto();
    db.read = () => Promise.reject(new Error("banco fora do ar"));
    const resposta = await quemSou(auth.professor).expect(500);
    expect(resposta.headers["set-cookie"]).toBeUndefined();
  });
});

describe("Origem das requisicoes de escrita (CSRF)", () => {
  it("recusa escrita vinda de pagina de outra origem, mesmo com o cookie", async () => {
    const { app, auth, quemSou } = await contexto();
    for (const origem of ["https://site-alheio.example", "null"]) {
      const resposta = await request(app).post("/api/auth/sair").set("Cookie", auth.professor).set("Origin", origem).expect(403);
      expect(resposta.body.error.code).toBe("ORIGEM_NAO_PERMITIDA");
    }
    await quemSou(auth.professor).expect(200);
  });

  it("aceita a mesma origem e nao confere leituras", async () => {
    const { app, auth } = await contexto();
    await request(app)
      .get("/api/auth/me")
      .set("Cookie", auth.professor)
      .set("Origin", "https://site-alheio.example")
      .expect(200);
    await request(app)
      .post("/api/auth/sair")
      .set("Cookie", auth.professor)
      .set("Host", "polar.test")
      .set("Origin", "https://polar.test")
      .expect(204);
  });
});
