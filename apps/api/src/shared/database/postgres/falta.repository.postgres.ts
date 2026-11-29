import type { Pool } from "pg";
import type { Falta } from "../../domain.js";
import { FALTA_REPETIDA, type FaltaRepository } from "../repositories/falta.repository.js";
import { conflict } from "../../errors/app-error.js";
import { dateOnlyFromDb, dbDateTime, isoFromDbRequired } from "./postgres-client.js";

interface FaltaRow {
  id: string;
  aluno_id: string;
  data: string;
  justificativa: string | null;
  registrada_por_id: string;
  criado_em: Date;
}

function toFalta(row: FaltaRow): Falta {
  return {
    id: row.id,
    alunoId: row.aluno_id,
    data: dateOnlyFromDb(row.data),
    justificativa: row.justificativa,
    registradaPorId: row.registrada_por_id,
    criadoEm: isoFromDbRequired(row.criado_em)
  };
}

const COLUNAS = "id, aluno_id, data, justificativa, registrada_por_id, criado_em";

export class PostgresFaltaRepository implements FaltaRepository {
  constructor(private readonly pool: Pool) {}

  // O servico ja confere antes; aqui fica a segunda barreira, para duas requisicoes
  // quase simultaneas que passem juntas pela conferencia.
  async create(falta: Falta): Promise<Falta> {
    try {
      await this.pool.query(`INSERT INTO faltas (${COLUNAS}) VALUES ($1, $2, $3, $4, $5, $6)`, [
        falta.id,
        falta.alunoId,
        falta.data,
        falta.justificativa,
        falta.registradaPorId,
        dbDateTime(falta.criadoEm)
      ]);
    } catch (erro) {
      const { code, constraint } = erro as { code?: string; constraint?: string };
      if (code === "23505" && constraint === "uq_faltas_aluno_data") {
        throw conflict(FALTA_REPETIDA);
      }
      throw erro;
    }
    return falta;
  }

  async listByAluno(alunoId: string): Promise<Falta[]> {
    const { rows } = await this.pool.query<FaltaRow>(
      `SELECT ${COLUNAS} FROM faltas WHERE aluno_id = $1 ORDER BY data DESC`,
      [alunoId]
    );
    return rows.map(toFalta);
  }
}
