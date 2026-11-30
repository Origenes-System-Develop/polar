import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { buildTestContext, testConfig, tokens } from "./helpers.js";

// Duas instancias da API sobre o mesmo banco, como na Vercel.
async function duasInstancias() {
  const ctx = await buildTestContext();
  const outra = await createApp({ config: testConfig, database: ctx.db, enviarEmail: null });
  return { ...ctx, instancias: [ctx.app, outra] as const };
}

describe("Limite compartilhado entre instancias", () => {
  it("o login soma as tentativas das duas", async () => {
    const { instancias } = await duasInstancias();
    const tentar = (i: number) => request(instancias[i % 2]!).post("/api/auth/login").send({ email: "ninguem@pola.test", senha: "senha-errada-123" });
    for (let i = 0; i < 20; i++) await tentar(i).expect(401);
    await tentar(20).expect(429);
  });

  it("os limites das demais rotas de /auth tambem somam", async () => {
    const { instancias } = await duasInstancias();
    const auth = await tokens(instancias[0]);
    const trocar = (i: number) => request(instancias[i % 2]!).patch("/api/auth/avatar").set("Cookie", auth.professor).send({ tipo: "iniciais" });
    for (let i = 0; i < 30; i++) await trocar(i).expect(200);
    await trocar(30).expect(429);
  });
});

describe("Redefinicao de senha pela administracao", () => {
  it("redefine a de outro ADM e recusa a propria", async () => {
    const { app, ids } = await buildTestContext();
    const auth = await tokens(app);
    const outro = await request(app)
      .post("/api/usuarios")
      .set("Cookie", auth.adm)
      .send({ nome: "Segundo Adm", email: "adm2@pola.test", papel: "ADM" })
      .expect(201);
    const nova = await request(app).post(`/api/usuarios/${outro.body.data.id}/redefinir-senha`).set("Cookie", auth.adm).expect(200);
    expect(nova.body.senhaTemporaria).toBeTruthy();
    await request(app).post(`/api/usuarios/${ids.adm}/redefinir-senha`).set("Cookie", auth.adm).expect(403);
  });
});
