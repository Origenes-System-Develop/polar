import type { DatabaseClient } from "../database.js";
import { StatusOcorrencia, type Ocorrencia, type OcorrenciaHistorico } from "../../domain.js";
import type { LinkCiencia } from "../../ciencia.js";

export interface OcorrenciaDuplicateParams {
  // Repetida se qualquer um destes alunos ja estiver em um registro igual.
  alunoIds: string[];
  categoria: string;
  descricao: string;
  criadoPorId: string;
  desde: Date;
}

export type HistoricoDaAtualizacao = OcorrenciaHistorico | ((atual: Ocorrencia) => OcorrenciaHistorico);

export interface OcorrenciaRepository {
  list(): Promise<Ocorrencia[]>;
  listByCriadoPor(criadoPorId: string): Promise<Ocorrencia[]>;
  listByBimestre(bimestre: number): Promise<Ocorrencia[]>;
  findById(id: string): Promise<Ocorrencia | null>;
  listHistorico(ocorrenciaId: string): Promise<OcorrenciaHistorico[]>;
  findDuplicate(params: OcorrenciaDuplicateParams): Promise<Ocorrencia | null>;
  create(ocorrencia: Ocorrencia, historico: OcorrenciaHistorico): Promise<Ocorrencia>;
  createHistorico(historico: OcorrenciaHistorico): Promise<OcorrenciaHistorico>;
  /**
   * Atualiza a ocorrencia e grava o historico na mesma transacao, com o registro
   * travado (fila no json, SELECT ... FOR UPDATE no postgres). O updater recebe o
   * registro lido dentro da transacao e pode lancar para abortar: nada e gravado.
   * O historico pode ser montado a partir desse mesmo registro.
   */
  updateWithHistorico(
    id: string,
    updater: (ocorrencia: Ocorrencia) => Ocorrencia,
    historico?: HistoricoDaAtualizacao
  ): Promise<Ocorrencia | null>;
  /** Grava a ciencia do responsavel de um aluno so se ainda nao houver; devolve a ocorrencia (null se nao existe). */
  registrarCiencia(id: string, alunoId: string, em: string): Promise<Ocorrencia | null>;
  /** Nonce e data do link de cada aluno que tem link proprio; os demais usam nonce vazio e a data do registro. */
  lerLinksCiencia(id: string): Promise<Map<string, LinkCiencia>>;
  renovarLinkCiencia(id: string, alunoId: string, link: LinkCiencia): Promise<void>;
}

export class JsonOcorrenciaRepository implements OcorrenciaRepository {
  constructor(private readonly db: DatabaseClient) {}

  async list(): Promise<Ocorrencia[]> {
    const state = await this.db.read();
    return state.ocorrencias;
  }

  async listByCriadoPor(criadoPorId: string): Promise<Ocorrencia[]> {
    const state = await this.db.read();
    return state.ocorrencias.filter((ocorrencia) => ocorrencia.criadoPorId === criadoPorId);
  }

  async listByBimestre(bimestre: number): Promise<Ocorrencia[]> {
  const state = await this.db.read();

  return state.ocorrencias.filter(
    (ocorrencia) => ocorrencia.bimestre === bimestre
  );
}

  async findById(id: string): Promise<Ocorrencia | null> {
    const state = await this.db.read();
    return state.ocorrencias.find((ocorrencia) => ocorrencia.id === id) ?? null;
  }

  async listHistorico(ocorrenciaId: string): Promise<OcorrenciaHistorico[]> {
    const state = await this.db.read();
    return state.ocorrenciaHistorico.filter((item) => item.ocorrenciaId === ocorrenciaId);
  }

  async findDuplicate(params: OcorrenciaDuplicateParams): Promise<Ocorrencia | null> {
    const state = await this.db.read();
    const categoria = params.categoria.trim().toLowerCase();
    const descricao = params.descricao.trim().toLowerCase();
    return (
      state.ocorrencias.find((ocorrencia) => {
        const criadaEm = new Date(ocorrencia.criadoEm);
        return (
          ocorrencia.envolvidos.some((envolvido) => params.alunoIds.includes(envolvido.alunoId)) &&
          ocorrencia.criadoPorId === params.criadoPorId &&
          ocorrencia.categoria.toLowerCase() === categoria &&
          ocorrencia.descricao.toLowerCase() === descricao &&
          ocorrencia.status !== StatusOcorrencia.ENCERRADA &&
          criadaEm >= params.desde
        );
      }) ?? null
    );
  }

  async create(ocorrencia: Ocorrencia, historico: OcorrenciaHistorico): Promise<Ocorrencia> {
    return this.db.transaction((state) => {
      // Como a coluna no PostgreSQL: sem ciencia, o campo vem nulo.
      const criada = { ...ocorrencia, envolvidos: ocorrencia.envolvidos.map((e) => ({ ...e, cienciaEm: e.cienciaEm ?? null })) };
      state.ocorrencias.push(criada);
      state.ocorrenciaHistorico.push(historico);
      return criada;
    });
  }

  async createHistorico(historico: OcorrenciaHistorico): Promise<OcorrenciaHistorico> {
    return this.db.transaction((state) => {
      state.ocorrenciaHistorico.push(historico);
      return historico;
    });
  }

  async updateWithHistorico(
    id: string,
    updater: (ocorrencia: Ocorrencia) => Ocorrencia,
    historico?: HistoricoDaAtualizacao
  ): Promise<Ocorrencia | null> {
    return this.db.transaction((state) => {
      const index = state.ocorrencias.findIndex((ocorrencia) => ocorrencia.id === id);
      const current = state.ocorrencias[index];
      if (index < 0 || !current) {
        return null;
      }

      const pedida = updater(current);
      // A ciencia de quem continua e preservada; quem entra ganha um link que vence a partir de agora.
      const antes = new Map(current.envolvidos.map((e) => [e.alunoId, e]));
      const updated: Ocorrencia = {
        ...pedida,
        alunoId: pedida.envolvidos[0]!.alunoId,
        envolvidos: pedida.envolvidos.map((e) => ({ ...e, cienciaEm: antes.get(e.alunoId)?.cienciaEm ?? null }))
      };
      for (const envolvido of updated.envolvidos) {
        if (!antes.has(envolvido.alunoId)) {
          state.linksCiencia[`${id}:${envolvido.alunoId}`] = { nonce: "", geradoEm: updated.atualizadoEm };
        }
      }
      for (const alunoId of antes.keys()) {
        if (!updated.envolvidos.some((e) => e.alunoId === alunoId)) delete state.linksCiencia[`${id}:${alunoId}`];
      }
      state.ocorrencias[index] = updated;
      if (historico) {
        state.ocorrenciaHistorico.push(typeof historico === "function" ? historico(current) : historico);
      }
      return updated;
    });
  }

  async registrarCiencia(id: string, alunoId: string, em: string): Promise<Ocorrencia | null> {
    return this.db.transaction((state) => {
      const ocorrencia = state.ocorrencias.find((item) => item.id === id);
      if (!ocorrencia) return null;
      const envolvido = ocorrencia.envolvidos.find((e) => e.alunoId === alunoId);
      if (envolvido) envolvido.cienciaEm ??= em;
      return ocorrencia;
    });
  }

  async lerLinksCiencia(id: string): Promise<Map<string, LinkCiencia>> {
    const prefixo = `${id}:`;
    return new Map(
      Object.entries((await this.db.read()).linksCiencia)
        .filter(([chave]) => chave.startsWith(prefixo))
        .map(([chave, link]) => [chave.slice(prefixo.length), link])
    );
  }

  async renovarLinkCiencia(id: string, alunoId: string, link: LinkCiencia): Promise<void> {
    await this.db.transaction((state) => {
      state.linksCiencia[`${id}:${alunoId}`] = link;
    });
  }
}
