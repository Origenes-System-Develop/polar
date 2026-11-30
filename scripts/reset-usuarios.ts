// Reset das contas de controle do POLAR.
//
// Apaga TODOS os usuarios e recria apenas as quatro contas fixas (uma por papel).
// Usa SQL direto, e nao a camada de repositorios, porque a interface compartilhada
// nao expoe delete de usuario de proposito -- e o sistema nunca deve apagar usuario
// pela API. Este script e uma ferramenta de operacao, nao um caminho da aplicacao.
//
// As tabelas que referenciam users por FK sao limpas junto, na ordem das dependencias.
// Isso significa que ocorrencias, historico, notas, faltas e auditoria tambem sao
// apagados: e um reset de base de teste, nao uma migracao de dados.
//
// Trava: com NODE_ENV=production ou banco fora desta maquina, o script recusa sem
// conectar. Para apagar mesmo assim: --confirmo-apagar-tudo e digitar o nome do banco.
// Antes de apagar, mostra quantas linhas cada tabela tem.

import bcrypt from "bcryptjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import dotenv from "dotenv";
import { PapelUsuario, type Usuario } from "../apps/api/src/shared/domain.js";
import { novoId } from "../apps/api/src/shared/utils/ids.js";
import { CONTAS, type Conta } from "../database/contas.js";
import { avaliarReset, confirmacaoValida } from "./reset-usuarios-trava.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.resolve(repoRoot, "apps/api/.env"), quiet: true });

// Ordem importa: filhas antes das pais.
const TABELAS_DEPENDENTES = [
  "solicitacoes_titular",
  "incidentes",
  "ocorrencia_historico",
  "notificacoes_ocorrencia",
  "ocorrencia_alunos",
  "notas",
  "faltas",
  "audit_logs",
  "ocorrencias"
];

function contaFixa(nome: string, email: string, papel: PapelUsuario, senhaHash: string): Usuario {
  const agora = new Date().toISOString();
  return {
    id: novoId(),
    nome,
    email,
    papel,
    senhaHash,
    ativo: true,
    // Contas de controle e teste: entram direto, sem tela de troca de senha.
    precisaTrocarSenha: false,
    tentativasLoginInvalidas: 0,
    versaoToken: 0,
    bloqueadoAte: null,
    ultimoLoginEm: null,
    criadoEm: agora,
    atualizadoEm: agora
  };
}

async function main(): Promise<void> {
  const senha = process.env.SEED_SENHA_PADRAO;
  if (!senha || senha.length < 8) {
    throw new Error("Defina SEED_SENHA_PADRAO (minimo 8 caracteres) para executar o reset.");
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL e obrigatorio para o reset de usuarios.");
  }

  // Antes de qualquer conexao: producao ou banco remoto so com confirmacao explicita.
  const decisao = avaliarReset({ nodeEnv: process.env.NODE_ENV, databaseUrl: url, argv: process.argv });
  if (!decisao.permitido) {
    throw new Error(decisao.motivo);
  }

  const { createPostgresPool, createPostgresRepositories } = await import(
    "../apps/api/src/shared/database/postgres/index.js"
  );
  const pool = createPostgresPool({
    url,
    ssl: process.env.DATABASE_SSL === "true" || process.env.DATABASE_SSL === "1"
  });

  try {
    const client = await pool.connect();
    try {
      console.log(`Banco: ${decisao.nomeBanco}. O reset vai apagar:`);
      for (const tabela of [...TABELAS_DEPENDENTES, "users"]) {
        const { rows } = await client.query<{ total: string }>(`SELECT count(*) AS total FROM ${tabela}`);
        console.log(`  ${tabela.padEnd(22)} ${rows[0]?.total ?? "0"} linha(s)`);
      }
      if (decisao.exigeConfirmacao) {
        const leitor = createInterface({ input: process.stdin, output: process.stdout });
        const digitado = await leitor.question(`Digite o nome do banco (${decisao.nomeBanco}) para apagar tudo: `);
        leitor.close();
        if (!confirmacaoValida(digitado, decisao.nomeBanco)) {
          throw new Error("Nome do banco nao confere. Nada foi apagado.");
        }
      }

      await client.query("BEGIN");
      // Libera, so nesta transacao, os gatilhos que protegem o historico e a auditoria.
      await client.query("SELECT set_config('polar.excecao', 'reset', true)");
      for (const tabela of TABELAS_DEPENDENTES) {
        await client.query(`DELETE FROM ${tabela}`);
      }
      const { rowCount } = await client.query("DELETE FROM users");
      await client.query("COMMIT");
      console.log(`${rowCount ?? 0} usuario(s) removido(s).`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const senhaHash = await bcrypt.hash(senha, 10);
    const repos = createPostgresRepositories(pool);
    const contas: Array<[Conta, PapelUsuario]> = [
      [CONTAS.professor, PapelUsuario.PROFESSOR],
      [CONTAS.coordenacao, PapelUsuario.COORDENADOR],
      [CONTAS.direcao, PapelUsuario.DIRETOR],
      [CONTAS.adm, PapelUsuario.ADM]
    ];

    for (const [conta, papel] of contas) {
      await repos.users.create(contaFixa(conta.nome, conta.email, papel, senhaHash));
      console.log(`  ${papel.padEnd(11)} ${conta.email}`);
    }

    console.log("Reset concluído. Todas as contas usam a senha de SEED_SENHA_PADRAO.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  // 42P01 = undefined_table no PostgreSQL.
  if (typeof error === "object" && error !== null && "code" in error && error.code === "42P01") {
    console.error('Tabelas nao encontradas. Aplique o schema antes: psql "$DATABASE_URL" -f database/schema.sql');
  }
  console.error(error);
  process.exitCode = 1;
});
