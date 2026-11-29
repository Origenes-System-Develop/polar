import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { avaliarReset, confirmacaoValida, FLAG_CONFIRMACAO } from "../../../../scripts/reset-usuarios-trava.js";

const LOCAL = "postgresql://polar:polar@127.0.0.1:5433/polar_test";
const REMOTO = "postgresql://postgres:x@aws-0-sa-east-1.pooler.supabase.com:6543/postgres";

describe("trava do reset-usuarios", () => {
  it("permite sem confirmacao num banco local fora de producao", () => {
    expect(avaliarReset({ nodeEnv: "development", databaseUrl: LOCAL, argv: [] })).toEqual({
      permitido: true,
      exigeConfirmacao: false,
      nomeBanco: "polar_test"
    });
  });

  it("recusa com NODE_ENV=production, mesmo com banco local", () => {
    const decisao = avaliarReset({ nodeEnv: "production", databaseUrl: LOCAL, argv: [] });
    expect(decisao.permitido).toBe(false);
  });

  it("recusa banco remoto sem a flag", () => {
    const decisao = avaliarReset({ nodeEnv: "development", databaseUrl: REMOTO, argv: [] });
    expect(decisao).toMatchObject({ permitido: false });
    expect(!decisao.permitido && decisao.motivo).toContain("Nada foi apagado");
  });

  it("com a flag, exige digitar o nome do banco", () => {
    const decisao = avaliarReset({ nodeEnv: "production", databaseUrl: REMOTO, argv: [FLAG_CONFIRMACAO] });
    expect(decisao).toEqual({ permitido: true, exigeConfirmacao: true, nomeBanco: "postgres" });
    expect(confirmacaoValida("postgres", "postgres")).toBe(true);
    expect(confirmacaoValida("sim", "postgres")).toBe(false);
    expect(confirmacaoValida("", "")).toBe(false);
  });

  it("o script termina com erro em producao e nao conecta ao banco", () => {
    const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
    const tsx = createRequire(path.join(raiz, "apps/api/package.json")).resolve("tsx/cli");
    // Porta 1: se o script tentasse conectar, o erro seria de conexao, e nao a recusa.
    const execucao = spawnSync(process.execPath, [tsx, path.join(raiz, "scripts/reset-usuarios.ts")], {
      env: { ...process.env, NODE_ENV: "production", DATABASE_URL: "postgresql://x:y@127.0.0.1:1/polar", SEED_SENHA_PADRAO: "senha-de-teste-123" },
      encoding: "utf8"
    });
    expect(execucao.status).toBe(1);
    expect(execucao.stderr).toContain("Reset recusado: NODE_ENV=production");
    expect(execucao.stdout).not.toContain("removido");
  }, 30_000);
});
