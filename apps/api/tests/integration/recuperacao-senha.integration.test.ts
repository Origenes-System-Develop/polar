import { randomBytes } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { redefinirSenhaManual } from "../../src/modules/users/redefinir-senha-manual.js";
import { createJsonRepositories } from "../../src/shared/services.js";
import type { MensagemEmail } from "../../src/shared/email.js";
import { buildTestContext, login, SENHAS_TESTE, tokens } from "./helpers.js";

const senhaNova = randomBytes(12).toString("base64url");

async function contexto(options: { semEmail?: boolean } = {}) {
  const enviados: MensagemEmail[] = [];
  const ctx = await buildTestContext(
    options.semEmail ? {} : { enviarEmail: async (m) => void enviados.push(m), appUrl: "https://polar.test/" }
  );
  const pedir = (email: string) => request(ctx.app).post("/api/auth/esqueci-senha").send({ email });
  const redefinir = (token: string, novaSenha = senhaNova) => request(ctx.app).post("/api/auth/redefinir-senha").send({ token, novaSenha });
  const entrar = (email: string, senha: string) => request(ctx.app).post("/api/auth/login").send({ email, senha });
  const tokenDe = (m: MensagemEmail) => /https:\/\/polar\.test\/redefinir-senha#(\S+)/.exec(m.texto)![1]!;
  return { ...ctx, enviados, pedir, redefinir, entrar, tokenDe };
}

describe("Esqueci minha senha", () => {
  it("responde igual para e-mail que existe, que nao existe e conta desativada; so o ativo recebe", async () => {
    const { pedir, enviados, db, ids } = await contexto();
    await db.transaction((state) => {
      state.usuarios.find((u) => u.id === ids.diretor)!.ativo = false;
    });
    const respostas = [];
    for (const email of ["professor@pola.test", "ninguem@pola.test", "diretor@pola.test"]) {
      const r = await pedir(email).expect(204);
      respostas.push(r.text);
    }
    expect(new Set(respostas).size).toBe(1);
    expect(enviados.map((m) => m.para)).toEqual(["professor@pola.test"]);
  });

  it("o link troca a senha uma vez, derruba as sessoes, destrava a conta e nao guarda o token", async () => {
    const { app, db, pedir, redefinir, entrar, enviados, tokenDe, ids } = await contexto();
    const aberta = await login(app, "professor@pola.test", SENHAS_TESTE.professor);
    for (let i = 0; i < 5; i += 1) await entrar("professor@pola.test", "senha-errada").expect(401);
    await pedir("professor@pola.test").expect(204);
    const token = tokenDe(enviados[0]!);
    expect(JSON.stringify((await db.read()).recuperacoesSenha)).not.toContain(token);

    await redefinir(token, "curta").expect(400);
    await redefinir(token).expect(204);
    await redefinir(token).expect(400);
    await request(app).get("/api/auth/me").set("Cookie", aberta).expect(401);
    await entrar("professor@pola.test", senhaNova).expect(200);
    await entrar("professor@pola.test", SENHAS_TESTE.professor).expect(401);
    const logs = (await db.read()).auditLogs.filter((l) => l.acao === "SENHA_RECUPERADA");
    expect(logs.map((l) => l.usuarioId)).toEqual([ids.professor]);
  });

  it("link vencido, substituido por outro ou anterior a uma troca de senha nao vale", async () => {
    const { app, db, pedir, redefinir, enviados, tokenDe, ids } = await contexto();
    await pedir("professor@pola.test").expect(204);
    await db.transaction((state) => {
      state.recuperacoesSenha[0]!.expiraEm = new Date(Date.now() - 1000).toISOString();
    });
    await redefinir(tokenDe(enviados[0]!)).expect(400);

    await pedir("professor@pola.test").expect(204);
    await pedir("professor@pola.test").expect(204);
    await redefinir(tokenDe(enviados[1]!)).expect(400);

    const auth = await tokens(app);
    await request(app).post(`/api/usuarios/${ids.professor}/redefinir-senha`).set("Cookie", auth.diretor).expect(200);
    const recusa = await redefinir(tokenDe(enviados[2]!)).expect(400);
    expect(recusa.body.error.code).toBe("LINK_INVALIDO");
  });

  it("limita os pedidos por conta sem gastar o limite do login", async () => {
    const { pedir, entrar, enviados } = await contexto();
    for (let i = 0; i < 3; i += 1) await pedir("professor@pola.test").expect(204);
    await pedir("professor@pola.test").expect(429);
    expect(enviados).toHaveLength(3);
    await entrar("professor@pola.test", SENHAS_TESTE.professor).expect(200);
  });

  it("sem servidor de e-mail nada e gravado e a pagina de entrada sabe disso", async () => {
    const { app, db, pedir } = await contexto({ semEmail: true });
    await pedir("professor@pola.test").expect(204);
    expect((await db.read()).recuperacoesSenha).toEqual([]);
    const publico = await request(app).get("/api/publico/escola").expect(200);
    expect(publico.body.data.recuperacaoPorEmail).toBe(false);
    const comEmail = await contexto();
    const outro = await request(comEmail.app).get("/api/publico/escola").expect(200);
    expect(outro.body.data.recuperacaoPorEmail).toBe(true);
  });
});

describe("Aviso de conta de administracao bloqueada", () => {
  it("manda um e-mail quando bloqueia o ADM, e nao quando bloqueia outro perfil", async () => {
    const { entrar, enviados } = await contexto();
    for (let i = 0; i < 4; i += 1) await entrar("adm@pola.test", "senha-errada").expect(401);
    expect(enviados).toHaveLength(0);
    await entrar("adm@pola.test", "senha-errada").expect(401);
    await entrar("adm@pola.test", "senha-errada").expect(423);
    for (let i = 0; i < 5; i += 1) await entrar("professor@pola.test", "senha-errada").expect(401);
    expect(enviados.map((m) => [m.para, m.assunto])).toEqual([["adm@pola.test", "Conta de administração bloqueada no Polar"]]);
  });
});

describe("Redefinicao pelo servidor", () => {
  it("reativa, destrava, derruba sessoes, obriga a troca e registra na auditoria", async () => {
    const { app, db, entrar, ids } = await contexto();
    const auth = await tokens(app);
    await db.transaction((state) => {
      Object.assign(state.usuarios.find((u) => u.id === ids.adm)!, { ativo: false, bloqueadoAte: "2999-01-01T00:00:00.000Z" });
    });
    const repos = createJsonRepositories(db);

    await expect(redefinirSenhaManual(repos, "ninguem@pola.test")).rejects.toThrow(/Nenhuma conta/);
    const senha = await redefinirSenhaManual(repos, "ADM@pola.test");

    await request(app).get("/api/auth/me").set("Cookie", auth.adm).expect(401);
    const entrada = await entrar("adm@pola.test", senha).expect(200);
    expect(entrada.body.user.precisaTrocarSenha).toBe(true);
    const log = (await db.read()).auditLogs.find((l) => l.acao === "SENHA_REDEFINIDA_MANUAL");
    expect(log).toMatchObject({ usuarioId: null, entidadeId: ids.adm, metadata: { ator: "sistema", origem: "script" } });
  });
});
