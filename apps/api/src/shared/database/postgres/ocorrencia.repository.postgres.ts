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
  status: StatusOcorrencia;
  criado_por_id: string;
  criado_em: Date;
  atualizado_em: Date;
  // Montado por json_agg: as datas chegam como texto.
  envolvidos: Array<{ alunoId: string; papel: PapelAluno; cienciaEm: string | null }>;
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
    status: row.status,
    criadoPorId: row.criado_por_id,
    criadoEm: isoFromDbRequired(row.criado_em),
    atualizadoEm: isoFromDbRequired(row.atualizado_em),
    envolvidos: row.envolvidos.map((e) => ({ ...e, cienciaEm: e.cienciaEm ? new Date(e.cienciaEm).toISOString() : null }))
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
  "id, aluno_id, categoria, bimestre, prioridade, descricao, local, testemunhas, status, criado_por_id, criado_em, atualizado_em";


const ENVOLVIDOS = `(SELECT coalesce(json_agg(json_build_object('alunoId', e.aluno_id, 'papel', e.papel, 'cienciaEm', e.ciencia_em)
    ORDER BY e.ordem, e.aluno_id), '[]'::json) FROM ocorrencia_alunos e WHERE e.ocorrencia_id = ocorrencias.id) AS envolvidos`;

const COLUNAS_LEITURA = `${COLUNAS}, ${ENVOLVIDOS}`;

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

// Grava a lista na ordem informada. A ciencia de quem ja estava nao muda; `linkEm` marca o inicio
// do prazo do link de quem entra depois do registro.
async function gravarEnvolvidos(client: PoolClient, ocorrencia: Ocorrencia, linkEm: Date | string | null): Promise<void> {
  await client.query("DELETE FROM ocorrencia_alunos WHERE ocorrencia_id = $1 AND NOT (aluno_id = ANY($2::bpchar[]))", [
    ocorrencia.id,
    ocorrencia.envolvidos.map((e) => e.alunoId)
  ]);
  await client.query(
    `INSERT INTO ocorrencia_alunos (ocorrencia_id, aluno_id, papel, ordem, ciencia_link_em)
     SELECT $1, lista.aluno_id, lista.papel::papel_aluno_ocorrencia, lista.ordem, $4::timestamptz
       FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS lista(aluno_id, papel, ordem)
     ON CONFLICT (ocorrencia_id, aluno_id) DO UPDATE SET papel = EXCLUDED.papel, ordem = EXCLUDED.ordem`,
    [ocorrencia.id, ocorrencia.envolvidos.map((e) => e.alunoId), ocorrencia.envolvidos.map((e) => e.papel), linkEm]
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
        WHERE EXISTS (SELECT 1 FROM ocorrencia_alunos e WHERE e.ocorrencia_id = ocorrencias.id AND e.aluno_id = ANY($1::bpchar[]))
          AND criado_por_id = $2
          AND LOWER(categoria) = $3
          AND LOWER(descricao) = $4
          AND status <> 'ENCERRADA'
          AND criado_em >= $5
        LIMIT 1`,
      [
        params.alunoIds,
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
        `INSERT INTO ocorrencias (${COLUNAS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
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
          dbDateTime(ocorrencia.atualizadoEm)
        ]
      );
      await gravarEnvolvidos(client, ocorrencia, null);
      await insertHistorico(client, historico);
      return { ...ocorrencia, envolvidos: ocorrencia.envolvidos.map((e) => ({ ...e, cienciaEm: null })) };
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
      // Primeiro a trava, depois a leitura: assim a lista de alunos ja vem atualizada.
      await client.query("SELECT 1 FROM ocorrencias WHERE id = $1 FOR UPDATE", [id]);
      const { rows } = await client.query<OcorrenciaRow>(`SELECT ${COLUNAS_LEITURA} FROM ocorrencias WHERE id = $1`, [id]);
      const row = rows[0];
      if (!row) {
        return null;
      }

      const atual = toOcorrencia(row);
      const updated = updater(atual);
      await client.query(
        `UPDATE ocorrencias
           SET categoria = $1, prioridade = $2, descricao = $3, local = $4, testemunhas = $5, status = $6, atualizado_em = $7,
               aluno_id = $9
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
          updated.envolvidos[0]!.alunoId
        ]
      );
      await gravarEnvolvidos(client, updated, dbDateTime(updated.atualizadoEm));
      if (historico) {
        await insertHistorico(client, typeof historico === "function" ? historico(atual) : historico);
      }
      const gravada = await client.query<OcorrenciaRow>(`SELECT ${COLUNAS_LEITURA} FROM ocorrencias WHERE id = $1`, [id]);
      return toOcorrencia(gravada.rows[0]!);
    });
  }

  async registrarCiencia(id: string, alunoId: string, em: string): Promise<Ocorrencia | null> {
    // So a primeira confirmacao vale: um clique repetido nao muda a data.
    await this.pool.query(
      "UPDATE ocorrencia_alunos SET ciencia_em = $1 WHERE ocorrencia_id = $2 AND aluno_id = $3 AND ciencia_em IS NULL",
      [dbDateTime(em), id, alunoId]
    );
    return this.findById(id);
  }

  async lerLinksCiencia(id: string): Promise<Map<string, LinkCiencia>> {
    const { rows } = await this.pool.query<{ aluno_id: string; ciencia_nonce: string; ciencia_link_em: Date | null }>(
      "SELECT aluno_id, ciencia_nonce, ciencia_link_em FROM ocorrencia_alunos WHERE ocorrencia_id = $1",
      [id]
    );
    return new Map(
      rows.map((row) => [
        row.aluno_id,
        { nonce: row.ciencia_nonce, geradoEm: row.ciencia_link_em ? isoFromDbRequired(row.ciencia_link_em) : null }
      ])
    );
  }

  async renovarLinkCiencia(id: string, alunoId: string, link: LinkCiencia): Promise<void> {
    await this.pool.query(
      "UPDATE ocorrencia_alunos SET ciencia_nonce = $3, ciencia_link_em = $4 WHERE ocorrencia_id = $1 AND aluno_id = $2",
      [id, alunoId, link.nonce, link.geradoEm ? dbDateTime(link.geradoEm) : null]
    );
  }
}
