import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestContext, SENHAS_TESTE } from "./helpers.js";

describe("Login so por e-mail", () => {
  it("aceita o e-mail sem diferenciar maiusculas nem espacos nas pontas", async () => {
    const { app } = await buildTestContext();
    await request(app).post("/api/auth/login").send({ email: "  Professor@POLA.test ", senha: SENHAS_TESTE.professor }).expect(200);
  });

  it("recusa o nome do usuario, com a mesma resposta de senha errada", async () => {
    const { app } = await buildTestContext();
    const resposta = await request(app).post("/api/auth/login").send({ email: "Professor", senha: SENHAS_TESTE.professor }).expect(401);
    expect(resposta.body.error.message).toBe("E-mail ou senha invalidos.");
  });
});
