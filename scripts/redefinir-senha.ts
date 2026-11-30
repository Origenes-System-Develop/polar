// Gera uma senha provisoria para uma conta, sem apagar nada. Use quando nenhuma conta consegue
// redefinir pela tela (docs/deploy/recuperacao-de-acesso.md).
// Uso: pnpm redefinir:senha --email pessoa@escola   (le DATABASE_URL de apps/api/.env)

import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { redefinirSenhaManual } from "../apps/api/src/modules/users/redefinir-senha-manual.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.resolve(repoRoot, "apps/api/.env"), quiet: true });

async function main(): Promise<void> {
  const email = process.argv[process.argv.indexOf("--email") + 1];
  if (!process.argv.includes("--email") || !email) {
    throw new Error("Informe a conta: pnpm redefinir:senha --email pessoa@escola");
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL e obrigatorio para redefinir a senha.");
  }

  const { createPostgresPool, createPostgresRepositories } = await import(
    "../apps/api/src/shared/database/postgres/index.js"
  );
  const pool = createPostgresPool({ url, ssl: process.env.DATABASE_SSL === "true" || process.env.DATABASE_SSL === "1" });
  try {
    // Mostra onde vai mexer, sem a senha da conexao.
    const { hostname, pathname } = new URL(url);
    console.log(`Banco: ${hostname}${pathname}`);
    const senha = await redefinirSenhaManual(createPostgresRepositories(pool), email);
    console.log(`Senha provisoria de ${email}: ${senha}`);
    console.log("Ela aparece so aqui. Entregue pessoalmente; a troca e obrigatoria no primeiro acesso.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
