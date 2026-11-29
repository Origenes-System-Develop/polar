import type { ViradaAnoRepository } from "./database/repositories/virada-ano.repository.js";
import { JsonViradaAnoRepository } from "./database/repositories/virada-ano.repository.json.js";
import type { AppConfig } from "./config.js";
import { criarEnviarEmail, type EnviarEmail } from "./email.js";
import { createJsonDatabase, type DatabaseClient } from "./database/database.js";
import { JsonUserRepository, type UserRepository } from "./database/repositories/user.repository.js";
import { JsonTurmaRepository, type TurmaRepository } from "./database/repositories/turma.repository.js";
import { JsonAlunoRepository, type AlunoRepository } from "./database/repositories/aluno.repository.js";
import {
  JsonAlunoTurmaHistoricoRepository,
  type AlunoTurmaHistoricoRepository
} from "./database/repositories/aluno-turma-historico.repository.js";
import {
  JsonOcorrenciaRepository,
  type OcorrenciaRepository
} from "./database/repositories/ocorrencia.repository.js";
import { JsonNotaRepository, type NotaRepository } from "./database/repositories/nota.repository.js";
import { JsonFaltaRepository, type FaltaRepository } from "./database/repositories/falta.repository.js";
import {
  JsonTentativaLoginRepository,
  type TentativaLoginRepository
} from "./database/repositories/tentativa-login.repository.js";
import {
  JsonAnonimizacaoRepository,
  type AnonimizacaoRepository
} from "./database/repositories/anonimizacao.repository.js";
import { JsonCategoriaRepository, type CategoriaRepository } from "./database/repositories/categoria.repository.js";
import { JsonConfiguracaoRepository, type ConfiguracaoRepository } from "./database/repositories/configuracao.repository.js";
import { EscolaService } from "../modules/escola/escola.service.js";
import { JsonAuditRepository, type AuditRepository } from "./database/repositories/audit.repository.js";
import {
  JsonNotificacaoOcorrenciaRepository,
  type NotificacaoOcorrenciaRepository
} from "./database/repositories/notificacao-ocorrencia.repository.js";
import { AuthService } from "../modules/auth/auth.service.js";
import { UsersService } from "../modules/users/users.service.js";
import { TurmasService } from "../modules/turmas/turmas.service.js";
import { AlunosService } from "../modules/alunos/alunos.service.js";
import { OcorrenciasService } from "../modules/ocorrencias/ocorrencias.service.js";
import { CienciaService } from "../modules/ciencia/ciencia.service.js";
import { NotasService } from "../modules/notas/notas.service.js";
import { FaltasService } from "../modules/faltas/faltas.service.js";
import { DashboardService } from "../modules/dashboard/dashboard.service.js";
import { RelatoriosService } from "../modules/relatorios/relatorios.service.js";
import { AuditoriaService } from "../modules/auditoria/auditoria.service.js";
import { CategoriasService } from "../modules/categorias/categorias.service.js";
import { RecuperacaoService } from "../modules/auth/recuperacao.service.js";
import { LgpdService } from "../modules/lgpd/lgpd.service.js";
import { createJsonLgpdRepository, type LgpdRepository } from "./database/repositories/lgpd.repository.js";
import {
  JsonRecuperacaoSenhaRepository,
  type RecuperacaoSenhaRepository
} from "./database/repositories/recuperacao-senha.repository.js";
import { segredoDaCiencia } from "./ciencia.js";

export interface Repositories {
  users: UserRepository;
  turmas: TurmaRepository;
  alunos: AlunoRepository;
  alunosTurmasHistorico: AlunoTurmaHistoricoRepository;
  viradaAno: ViradaAnoRepository;
  ocorrencias: OcorrenciaRepository;
  notificacoesOcorrencia: NotificacaoOcorrenciaRepository;
  notas: NotaRepository;
  faltas: FaltaRepository;
  audit: AuditRepository;
  configuracoes: ConfiguracaoRepository;
  tentativasLogin: TentativaLoginRepository;
  anonimizacao: AnonimizacaoRepository;
  categorias: CategoriaRepository;
  recuperacaoSenha: RecuperacaoSenhaRepository;
  lgpd: LgpdRepository;
}

export interface Services {
  auth: AuthService;
  users: UsersService;
  turmas: TurmasService;
  alunos: AlunosService;
  ocorrencias: OcorrenciasService;
  notas: NotasService;
  faltas: FaltasService;
  dashboard: DashboardService;
  relatorios: RelatoriosService;
  auditoria: AuditoriaService;
  escola: EscolaService;
  ciencia: CienciaService;
  // Contadores do limite de login, usados direto pelo middleware.
  tentativasLogin: TentativaLoginRepository;
  categorias: CategoriasService;
  recuperacao: RecuperacaoService;
  lgpd: LgpdService;
}

export interface ServiceContainer {
  repositories: Repositories;
  services: Services;
  close(): Promise<void>;
}

export function createJsonRepositories(db: DatabaseClient): Repositories {
  return {
    users: new JsonUserRepository(db),
    turmas: new JsonTurmaRepository(db),
    alunos: new JsonAlunoRepository(db),
    alunosTurmasHistorico: new JsonAlunoTurmaHistoricoRepository(db),
    viradaAno: new JsonViradaAnoRepository(db),
    ocorrencias: new JsonOcorrenciaRepository(db),
    notificacoesOcorrencia: new JsonNotificacaoOcorrenciaRepository(db),
    notas: new JsonNotaRepository(db),
    faltas: new JsonFaltaRepository(db),
    audit: new JsonAuditRepository(db),
    configuracoes: new JsonConfiguracaoRepository(db),
    tentativasLogin: new JsonTentativaLoginRepository(db),
    anonimizacao: new JsonAnonimizacaoRepository(db),
    categorias: new JsonCategoriaRepository(db),
    recuperacaoSenha: new JsonRecuperacaoSenhaRepository(db),
    lgpd: createJsonLgpdRepository(db)
  };
}

async function createRepositories(
  config: AppConfig,
  database?: DatabaseClient
): Promise<{ repositories: Repositories; close: () => Promise<void> }> {
  if (!database && config.databaseProvider === "postgres") {
    if (!config.databaseUrl) {
      throw new Error("DATABASE_URL e obrigatorio quando DATABASE_PROVIDER=postgres.");
    }
    // Import dinamico: mantem o driver pg fora do bundle quando o provider e JSON.
    const { createPostgresPool, createPostgresRepositories } = await import("./database/postgres/index.js");
    const pool = createPostgresPool({ url: config.databaseUrl, ssl: config.databaseSsl });
    return {
      repositories: createPostgresRepositories(pool),
      close: async () => {
        await pool.end();
      }
    };
  }

  const db = database ?? createJsonDatabase(config.databaseJsonPath);
  return {
    repositories: createJsonRepositories(db),
    close: async () => {}
  };
}

// enviarEmail: sobrescreve o envio real (testes). Sem ele, usa o SMTP da config.
export async function createServiceContainer(
  config: AppConfig,
  database?: DatabaseClient,
  enviarEmail: EnviarEmail | null = criarEnviarEmail(config)
): Promise<ServiceContainer> {
  const { repositories, close } = await createRepositories(config, database);

  const auth = new AuthService(repositories.users, repositories.audit, config, repositories.configuracoes, enviarEmail);
  const escola = new EscolaService(repositories.configuracoes, repositories.audit, config);
  const segredoCiencia = segredoDaCiencia(config.cienciaSecret, config.jwtSecret);
  const alunos = new AlunosService(repositories.alunos, repositories.alunosTurmasHistorico, repositories.turmas, repositories.ocorrencias, repositories.audit, repositories.anonimizacao);
  const services: Services = {
    auth,
    users: new UsersService(repositories.users, repositories.audit),
    turmas: new TurmasService(repositories.turmas, repositories.alunos, repositories.alunosTurmasHistorico, repositories.viradaAno, repositories.audit, repositories.configuracoes),
    alunos,
    lgpd: new LgpdService(repositories, alunos, enviarEmail, config.schoolName),
    ocorrencias: new OcorrenciasService(
      repositories.ocorrencias,
      repositories.alunos,
      repositories.turmas,
      repositories.notificacoesOcorrencia,
      repositories.audit,
      repositories.users,
      repositories.categorias,
      enviarEmail,
      config.appUrl,
      segredoCiencia,
      repositories.configuracoes
    ),
    notas: new NotasService(repositories.notas, repositories.alunos, repositories.audit),
    faltas: new FaltasService(repositories.faltas, repositories.alunos, repositories.audit),
    dashboard: new DashboardService(repositories.ocorrencias, repositories.users),
    relatorios: new RelatoriosService(repositories.ocorrencias, repositories.alunos, repositories.turmas, repositories.alunosTurmasHistorico),
    auditoria: new AuditoriaService(repositories.audit, repositories.users),
    escola,
    tentativasLogin: repositories.tentativasLogin,
    categorias: new CategoriasService(repositories.categorias, repositories.audit),
    recuperacao: new RecuperacaoService(
      repositories.users,
      repositories.recuperacaoSenha,
      repositories.audit,
      enviarEmail,
      config.appUrl,
      config.nodeEnv === "test" ? 0 : 2000
    ),
    ciencia: new CienciaService(repositories.ocorrencias, repositories.alunos, repositories.audit, escola, segredoCiencia)
  };

  await auth.bootstrapAdminIfNeeded();

  return {
    repositories,
    services,
    close
  };
}
