import type { Pool, PoolClient } from "pg";
import {
  PapelAluno,
  type Ocorrencia,
  type OcorrenciaHistorico,
  type PrioridadeOcorrencia,
  type StatusOcorrencia
} from "../../domain.js";
import type {
  HistoricoDaAtualizacao,
  OcorrenciaDuplicateParams,
  OcorrenciaRepository
} from "../repositories/ocorrencia.repository.js";
import type { LinkCiencia } from "../../ciencia.js";
import { dbDateTime, isoFromDbRequired, withTransaction } from "./postgres-client.js";

interface OcorrenciaRow {
  id: string;
  aluno_id: string;
  categoria: string;
  bimestre: number;
  prioridade: PrioridadeOcorrencia;
  descricao: string;
  local: string;
  testemunhas: string;
  papel_aluno: PapelAluno;
  status: StatusOcorrencia;
  criado_por_id: string;
  criado_em: Date;
  atualizado_em: Date;
  ciencia_em: Date | null;
}

interface HistoricoRow {
  id: string;
  ocorrencia_id: string;
  status: StatusOcorrencia;
  acao: string;
  observacao: string | null;
  usuario_id: string;
  criado_em: Date;
}

function toOcorrencia(row: OcorrenciaRow): Ocorrencia {
  return {
    id: row.id,
    alunoId: row.aluno_id,
    categoria: row.categoria,
    bimestre: row.bimestre,
    prioridade: row.prioridade,
    descricao: row.descricao,
    local: row.local,
    testemunhas: row.testemunhas,
    papelAluno: row.papel_aluno,
    status: row.status,
    criadoPorId: row.criado_por_id,
    criadoEm: isoFromDbRequired(row.criado_em),
    atualizadoEm: isoFromDbRequired(row.atualizado_em),
    cienciaEm: row.ciencia_em ? isoFromDbRequired(row.ciencia_em) : null
  };
}

function toHistorico(row: HistoricoRow): OcorrenciaHistorico {
  return {
    id: row.id,
    ocorrenciaId: row.ocorrencia_id,
    status: row.status,
    acao: row.acao,
    observacao: row.observacao,
    usuarioId: row.usuario_id,
    criadoEm: isoFromDbRequired(row.criado_em)
  };
} const COLUNAS =
  "id, aluno_id, categoria, bimestre, prioridade, descricao, local, testemunhas, status, criado_por_id, criado_em, atualizado_em, papel_aluno";


// ciencia_em so e lida: entra no insert como NULL padrao e muda so em registrarCiencia.
const COLUNAS_LEITURA = `${COLUNAS}, ciencia_em`;

const COLUNAS_HISTORICO =
  "id, ocorrencia_id, status, acao, observacao, usuario_id, criado_em";

async function insertHistorico(executor: Pool | PoolClient, historico: OcorrenciaHistorico): Promise<void> {
  await executor.query(
    `INSERT INTO ocorrencia_historico (${COLUNAS_HISTORICO}) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      historico.id,
      historico.ocorrenciaId,
      historico.status,
      historico.acao,
      historico.observacao,
      historico.usuarioId,
      dbDateTime(historico.criadoEm)
    ]
  );
}

export class PostgresOcorrenciaRepository implements OcorrenciaRepository {
  constructor(private readonly pool: Pool) { }

  async list(): Promise<Ocorrencia[]> {
    const { rows } = await this.pool.query<OcorrenciaRow>(
      `SELECT ${COLUNAS_LEITURA} FROM ocorrencias ORDER BY criado_em DESC`
    );
    return rows.map(toOcorrencia);
  }

  async listByCriadoPor(criadoPorId: string): Promise<Ocorrencia[]> {
    const { rows } = await this.pool.query<OcorrenciaRow>(
      `SELECT ${COLUNAS_LEITURA} FROM ocorrencias WHERE criado_por_id = $1 ORDER BY criado_em DESC`,
      [criadoPorId]
    );
    return rows.map(toOcorrencia);
  }
  async listByBimestre(bimestre: number): Promise<Ocorrencia[]> {
    const { rows } = await this.pool.query<OcorrenciaRow>(
      `SELECT ${COLUNAS_LEITURA}
       FROM ocorrencias
      WHERE bimestre = $1
      ORDER BY criado_em DESC`,
      [bimestre]
    );

    return rows.map(toOcorrencia);
  }


  async findById(id: string): Promise<Ocorrencia | null> {
    const { rows } = await this.pool.query<OcorrenciaRow>(
      `SELECT ${COLUNAS_LEITURA} FROM ocorrencias WHERE id = $1 LIMIT 1`,
      [id]
    );
    const row = rows[0];
    return row ? toOcorrencia(row) : null;
  }

  async listHistorico(ocorrenciaId: string): Promise<OcorrenciaHistorico[]> {
    const { rows } = await this.pool.query<HistoricoRow>(
      `SELECT ${COLUNAS_HISTORICO} FROM ocorrencia_historico WHERE ocorrencia_id = $1 ORDER BY criado_em`,
      [ocorrenciaId]
    );
    return rows.map(toHistorico);
  }

  async findDuplicate(params: OcorrenciaDuplicateParams): Promise<Ocorrencia | null> {
    const { rows } = await this.pool.query<OcorrenciaRow>(
      `SELECT ${COLUNAS_LEITURA}
         FROM ocorrencias
        WHERE aluno_id = $1
          AND criado_por_id = $2
          AND LOWER(categoria) = $3
          AND LOWER(descricao) = $4
          AND status <> 'ENCERRADA'
          AND criado_em >= $5
        LIMIT 1`,
      [
        params.alunoId,
        params.criadoPorId,
        params.categoria.trim().toLowerCase(),
        params.descricao.trim().toLowerCase(),
        params.desde
      ]
    );
    const row = rows[0];
    return row ? toOcorrencia(row) : null;
  }

  async create(ocorrencia: Ocorrencia, historico: OcorrenciaHistorico): Promise<Ocorrencia> {
    // Ocorrencia e primeiro registro de historico sao gravados atomicamente.
    return withTransaction(this.pool, async (client) => {
      await client.query(
        `INSERT INTO ocorrencias (${COLUNAS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          ocorrencia.id,
          ocorrencia.alunoId,
          ocorrencia.categoria,
          ocorrencia.bimestre,
          ocorrencia.prioridade,
          ocorrencia.descricao,
          ocorrencia.local ?? "",
          ocorrencia.testemunhas ?? "",
          ocorrencia.status,
          ocorrencia.criadoPorId,
          dbDateTime(ocorrencia.criadoEm),
          dbDateTime(ocorrencia.atualizadoEm),
          ocorrencia.papelAluno ?? PapelAluno.NAO_INFORMADO
        ]
      );
      await insertHistorico(client, historico);
      return ocorrencia;
    });
  }

  async createHistorico(historico: OcorrenciaHistorico): Promise<OcorrenciaHistorico> {
    await insertHistorico(this.pool, historico);
    return historico;
  }

  async updateWithHistorico(
    id: string,
    updater: (ocorrencia: Ocorrencia) => Ocorrencia,
    historico?: HistoricoDaAtualizacao
  ): Promise<Ocorrencia | null> {
    // Status novo e historico: gravados juntos ou nada e gravado.
    return withTransaction(this.pool, async (client) => {
      const { rows } = await client.query<OcorrenciaRow>(
        `SELECT ${COLUNAS_LEITURA} FROM ocorrencias WHERE id = $1 LIMIT 1 FOR UPDATE`,
        [id]
      );
      const row = rows[0];
      if (!row) {
        return null;
      }

      const atual = toOcorrencia(row);
      const updated = updater(atual);
      await client.query(
        `UPDATE ocorrencias
           SET categoria = $1, prioridade = $2, descricao = $3, local = $4, testemunhas = $5, status = $6, atualizado_em = $7,
               papel_aluno = $9
         WHERE id = $8`,
        [
          updated.categoria,
          updated.prioridade,
          updated.descricao,
          updated.local ?? "",
          updated.testemunhas ?? "",
          updated.status,
          dbDateTime(updated.atualizadoEm),
          id,
          updated.papelAluno ?? PapelAluno.NAO_INFORMADO
        ]
      );
      if (historico) {
        await insertHistorico(client, typeof historico === "function" ? historico(atual) : historico);
      }
      return updated;
    });
  }

  async registrarCiencia(id: string, em: string): Promise<Ocorrencia | null> {
    // So a primeira confirmacao vale: um clique repetido nao muda a data.
    await this.pool.query("UPDATE ocorrencias SET ciencia_em = $1 WHERE id = $2 AND ciencia_em IS NULL", [dbDateTime(em), id]);
    return this.findById(id);
  }

  async lerLinkCiencia(id: string): Promise<LinkCiencia> {
    const { rows } = await this.pool.query<{ ciencia_nonce: string; ciencia_link_em: Date | null }>(
      "SELECT ciencia_nonce, ciencia_link_em FROM ocorrencias WHERE id = $1",
      [id]
    );
    const row = rows[0];
    return { nonce: row?.ciencia_nonce ?? "", geradoEm: row?.ciencia_link_em ? isoFromDbRequired(row.ciencia_link_em) : null };
  }

  async renovarLinkCiencia(id: string, link: LinkCiencia): Promise<void> {
    await this.pool.query("UPDATE ocorrencias SET ciencia_nonce = $2, ciencia_link_em = $3 WHERE id = $1", [
      id,
      link.nonce,
      link.geradoEm ? dbDateTime(link.geradoEm) : null
    ]);
  }
}
