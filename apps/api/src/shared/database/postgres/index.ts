import { PostgresViradaAnoRepository } from "./virada-ano.repository.postgres.js";
import type { Pool } from "pg";
import type { Repositories } from "../../services.js";
import { PostgresUserRepository } from "./user.repository.postgres.js";
import { PostgresTurmaRepository } from "./turma.repository.postgres.js";
import { PostgresAlunoRepository } from "./aluno.repository.postgres.js";
import { PostgresAlunoTurmaHistoricoRepository } from "./aluno-turma-historico.repository.postgres.js";
import { PostgresOcorrenciaRepository } from "./ocorrencia.repository.postgres.js";
import { PostgresNotaRepository } from "./nota.repository.postgres.js";
import { PostgresFaltaRepository } from "./falta.repository.postgres.js";
import { PostgresConfiguracaoRepository } from "./configuracao.repository.postgres.js";
import { PostgresAuditRepository } from "./audit.repository.postgres.js";
import { PostgresNotificacaoOcorrenciaRepository } from "./notificacao-ocorrencia.repository.postgres.js";
import { PostgresTentativaLoginRepository } from "./tentativa-login.repository.postgres.js";
import { PostgresAnonimizacaoRepository } from "./anonimizacao.repository.postgres.js";
import { PostgresCategoriaRepository } from "./categoria.repository.postgres.js";
import { PostgresRecuperacaoSenhaRepository } from "./recuperacao-senha.repository.postgres.js";
import { createPostgresLgpdRepository } from "./lgpd.repository.postgres.js";

export { createPostgresPool, withTransaction } from "./postgres-client.js";

export function createPostgresRepositories(pool: Pool): Repositories {
  return {
    users: new PostgresUserRepository(pool),
    turmas: new PostgresTurmaRepository(pool),
    alunos: new PostgresAlunoRepository(pool),
    alunosTurmasHistorico: new PostgresAlunoTurmaHistoricoRepository(pool),
    viradaAno: new PostgresViradaAnoRepository(pool),
    ocorrencias: new PostgresOcorrenciaRepository(pool),
    notificacoesOcorrencia: new PostgresNotificacaoOcorrenciaRepository(pool),
    notas: new PostgresNotaRepository(pool),
    faltas: new PostgresFaltaRepository(pool),
    audit: new PostgresAuditRepository(pool),
    configuracoes: new PostgresConfiguracaoRepository(pool),
    tentativasLogin: new PostgresTentativaLoginRepository(pool),
    anonimizacao: new PostgresAnonimizacaoRepository(pool),
    categorias: new PostgresCategoriaRepository(pool),
    recuperacaoSenha: new PostgresRecuperacaoSenhaRepository(pool),
    lgpd: createPostgresLgpdRepository(pool)
  };
}
