import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIAS_COM_PAPEL_OBRIGATORIO, CATEGORIAS_OCORRENCIA, PapelAluno, type DatabaseState, type Ocorrencia } from "../domain.js";

export interface DatabaseClient {
  read(): Promise<DatabaseState>;
  write(state: DatabaseState): Promise<void>;
  transaction<T>(mutator: (state: DatabaseState) => Promise<T> | T): Promise<T>;
}

function clone<T>(value: T): T {
  if (value === undefined) {
    return value;
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createInitialState(): DatabaseState {
  return {
    usuarios: [],
    turmas: [],
    alunos: [],
    alunosTurmasHistorico: [],
    ocorrencias: [],
    ocorrenciaHistorico: [],
    notificacoesOcorrencia: [],
    notas: [],
    faltas: [],
    auditLogs: [],
    configuracoes: {},
    tentativasLogin: {},
    categorias: CATEGORIAS_OCORRENCIA.map((nome) => ({
      id: nome,
      nome,
      ativa: true,
      exigePapelAluno: CATEGORIAS_COM_PAPEL_OBRIGATORIO.includes(nome)
    })),
    linksCiencia: {},
    recuperacoesSenha: [],
    solicitacoes: [],
    incidentes: []
  };
}

// Arquivos anteriores tinham um aluno por ocorrencia, com a ciencia nela: mesma migracao do
// database/schema.sql.
function comEnvolvidos(ocorrencia: Ocorrencia): Ocorrencia {
  if (ocorrencia.envolvidos?.length) return ocorrencia;
  const { cienciaEm, papelAluno, ...resto } = ocorrencia as Ocorrencia & { cienciaEm?: string | null; papelAluno?: PapelAluno };
  return {
    ...resto,
    envolvidos: [{ alunoId: resto.alunoId, papel: papelAluno ?? PapelAluno.NAO_INFORMADO, cienciaEm: cienciaEm ?? null }]
  };
}

function linksPorAluno(links: DatabaseState["linksCiencia"], ocorrencias: Ocorrencia[]): DatabaseState["linksCiencia"] {
  const alunoDe = new Map(ocorrencias.map((o) => [o.id, o.alunoId]));
  return Object.fromEntries(
    Object.entries(links).map(([chave, link]) => [chave.includes(":") ? chave : `${chave}:${alunoDe.get(chave) ?? ""}`, link])
  );
}

function normalizeState(input: Partial<DatabaseState> | null): DatabaseState {
  const base = createInitialState();
  if (!input) {
    return base;
  }

  return {
    usuarios: Array.isArray(input.usuarios) ? input.usuarios : base.usuarios,
    turmas: Array.isArray(input.turmas) ? input.turmas : base.turmas,
    alunos: Array.isArray(input.alunos) ? input.alunos : base.alunos,
    alunosTurmasHistorico: Array.isArray(input.alunosTurmasHistorico) ? input.alunosTurmasHistorico : base.alunosTurmasHistorico,
    ocorrencias: Array.isArray(input.ocorrencias) ? input.ocorrencias.map(comEnvolvidos) : base.ocorrencias,
    ocorrenciaHistorico: Array.isArray(input.ocorrenciaHistorico)
      ? input.ocorrenciaHistorico
      : base.ocorrenciaHistorico,
    notificacoesOcorrencia: Array.isArray(input.notificacoesOcorrencia)
      ? input.notificacoesOcorrencia
      : base.notificacoesOcorrencia,
    notas: Array.isArray(input.notas) ? input.notas : base.notas,
    faltas: Array.isArray(input.faltas) ? input.faltas : base.faltas,
    auditLogs: Array.isArray(input.auditLogs) ? input.auditLogs : base.auditLogs,
    configuracoes: input.configuracoes && typeof input.configuracoes === "object" ? input.configuracoes : base.configuracoes,
    tentativasLogin: input.tentativasLogin && typeof input.tentativasLogin === "object" ? input.tentativasLogin : base.tentativasLogin,
    categorias: Array.isArray(input.categorias)
      ? input.categorias.map((c) => ({ ...c, exigePapelAluno: c.exigePapelAluno ?? CATEGORIAS_COM_PAPEL_OBRIGATORIO.includes(c.nome) }))
      : base.categorias,
    linksCiencia:
      input.linksCiencia && typeof input.linksCiencia === "object"
        ? linksPorAluno(input.linksCiencia, input.ocorrencias ?? [])
        : base.linksCiencia,
    recuperacoesSenha: Array.isArray(input.recuperacoesSenha) ? input.recuperacoesSenha : base.recuperacoesSenha,
    solicitacoes: Array.isArray(input.solicitacoes) ? input.solicitacoes : base.solicitacoes,
    incidentes: Array.isArray(input.incidentes) ? input.incidentes : base.incidentes
  };
}

export class MemoryDatabase implements DatabaseClient {
  private state: DatabaseState;
  // Mesma fila do JsonDatabase: sem ela, duas transacoes concorrentes partem da
  // mesma copia e a ultima a terminar descarta a gravacao da outra.
  private queue: Promise<void> = Promise.resolve();

  constructor(initialState: DatabaseState = createInitialState()) {
    this.state = clone(normalizeState(initialState));
  }

  async read(): Promise<DatabaseState> {
    return clone(this.state);
  }

  async write(state: DatabaseState): Promise<void> {
    this.state = clone(normalizeState(state));
  }

  async transaction<T>(mutator: (state: DatabaseState) => Promise<T> | T): Promise<T> {
    const previous = this.queue;
    let release: () => void = () => undefined;
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      const workingCopy = clone(this.state);
      const result = await mutator(workingCopy);
      this.state = clone(normalizeState(workingCopy));
      return clone(result);
    } finally {
      release();
    }
  }
}

export class JsonDatabase implements DatabaseClient {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async read(): Promise<DatabaseState> {
    return this.emFila(() => this.load());
  }

  async write(state: DatabaseState): Promise<void> {
    await this.emFila(() => this.save(normalizeState(state)));
  }

  async transaction<T>(mutator: (state: DatabaseState) => Promise<T> | T): Promise<T> {
    return this.emFila(async () => {
      const state = await this.load();
      const result = await mutator(state);
      await this.save(normalizeState(state));
      return clone(result);
    });
  }

  // Uma operacao no arquivo por vez, leitura inclusive: no Windows a troca do arquivo falha com
  // EPERM enquanto ele esta sendo lido. Dentro de uma transacao, usar so o `state` recebido
  // (chamar read() ali esperaria a propria transacao terminar).
  private emFila<T>(operacao: () => Promise<T>): Promise<T> {
    const resultado = this.queue.then(operacao);
    this.queue = resultado.catch(() => undefined);
    return resultado;
  }

  private async load(): Promise<DatabaseState> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      return normalizeState(JSON.parse(raw) as Partial<DatabaseState>);
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
        const initial = createInitialState();
        await this.save(initial);
        return initial;
      }

      throw error;
    }
  }

  private async save(state: DatabaseState): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.tmp`;
    await fs.writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    await fs.rename(temporaryPath, this.filePath);
  }
}

export function createMemoryDatabase(initialState?: DatabaseState): DatabaseClient {
  return new MemoryDatabase(initialState);
}

// Raiz do monorepo: primeiro diretorio acima deste modulo com pnpm-workspace.yaml.
// Vale tanto para o fonte (src/) quanto para o build (dist/). Sem o marcador
// (imagem que nao copiou o workspace), cai no diretorio de trabalho.
function encontrarRaizDoRepositorio(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (true) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) {
      return dir;
    }
    const pai = path.dirname(dir);
    if (pai === dir) {
      return process.cwd();
    }
    dir = pai;
  }
}

/**
 * Caminho relativo do banco JSON e sempre relativo a raiz do repositorio, como no
 * seed. Resolver pelo diretorio de trabalho quebrava o `pnpm dev`: o pnpm roda a
 * API dentro de apps/api, entao a API lia um arquivo vazio em
 * apps/api/apps/api/data/ em vez do que o seed populou.
 */
export function resolverCaminhoJson(filePath: string): string {
  return path.resolve(encontrarRaizDoRepositorio(), filePath);
}

export function createJsonDatabase(filePath: string): DatabaseClient {
  return new JsonDatabase(resolverCaminhoJson(filePath));
}
