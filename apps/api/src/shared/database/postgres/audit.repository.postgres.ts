import type { Pool, PoolClient } from "pg";
import type { AuditLog } from "../../domain.js";
import type { AuditRepository, FiltroAuditoria } from "../repositories/audit.repository.js";
import { dbDateTime, isoFromDbRequired } from "./postgres-client.js";

interface AuditRow {
  id: string;
  usuario_id: string | null;
  acao: string;
  entidade: string;
  entidade_id: string | null;
  // JSONB ja volta desserializado; nao ha JSON.parse defensivo aqui.
  metadata: Record<string, unknown>;
  criado_em: Date;
}

function toAuditLog(row: AuditRow): AuditLog {
  return {
    id: row.id,
    usuarioId: row.usuario_id,
    acao: row.acao,
    entidade: row.entidade,
    entidadeId: row.entidade_id,
    metadata: row.metadata,
    criadoEm: isoFromDbRequired(row.criado_em)
  };
}

const COLUNAS = "id, usuario_id, acao, entidade, entidade_id, metadata, criado_em";

// Monta o WHERE so com o que veio no filtro; os valores vao sempre como parametro.
function onde(filtro: FiltroAuditoria): { sql: string; valores: unknown[] } {
  const partes: string[] = [];
  const valores: unknown[] = [];
  const comparar = (coluna: string, operador: string, valor: unknown) => {
    valores.push(valor);
    partes.push(`${coluna} ${operador} $${valores.length}`);
  };
  if (filtro.usuarioId !== undefined) comparar("usuario_id", "=", filtro.usuarioId);
  if (filtro.acao !== undefined) comparar("acao", "=", filtro.acao);
  if (filtro.entidade !== undefined) comparar("entidade", "=", filtro.entidade);
  if (filtro.entidadeId === null) partes.push("entidade_id IS NULL");
  else if (filtro.entidadeId !== undefined) comparar("entidade_id", "=", filtro.entidadeId);
  if (filtro.de !== undefined) comparar("criado_em", ">=", filtro.de);
  if (filtro.ate !== undefined) comparar("criado_em", "<=", filtro.ate);
  return { sql: partes.length ? ` WHERE ${partes.join(" AND ")}` : "", valores };
}

export class PostgresAuditRepository implements AuditRepository {
  constructor(private readonly pool: Pool) {}

  async list(): Promise<AuditLog[]> {
    const { rows } = await this.pool.query<AuditRow>(`SELECT ${COLUNAS} FROM audit_logs ORDER BY criado_em DESC`);
    return rows.map(toAuditLog);
  }

  async consultar(filtro: FiltroAuditoria, limite: number, pagina: number): Promise<{ itens: AuditLog[]; total: number }> {
    const { sql, valores } = onde(filtro);
    const [linhas, contagem] = await Promise.all([
      this.pool.query<AuditRow>(
        `SELECT ${COLUNAS} FROM audit_logs${sql} ORDER BY criado_em DESC, id DESC LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
        [...valores, limite, (pagina - 1) * limite]
      ),
      this.pool.query<{ total: string }>(`SELECT count(*) AS total FROM audit_logs${sql}`, valores)
    ]);
    return { itens: linhas.rows.map(toAuditLog), total: Number(contagem.rows[0]?.total ?? 0) };
  }

  async existe(filtro: FiltroAuditoria): Promise<boolean> {
    const { sql, valores } = onde(filtro);
    const { rows } = await this.pool.query(`SELECT 1 FROM audit_logs${sql} LIMIT 1`, valores);
    return rows.length > 0;
  }

  async createWithClient(
    client: PoolClient,
    log: AuditLog
  ): Promise<AuditLog> {
    await client.query(
      `INSERT INTO audit_logs (${COLUNAS})
      VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        log.id,
        log.usuarioId,
        log.acao,
        log.entidade,
        log.entidadeId,
        JSON.stringify(log.metadata ?? {}),
        dbDateTime(log.criadoEm)
      ]
    );

    return log;
  }

  async create(log: AuditLog): Promise<AuditLog> {
    await this.pool.query(`INSERT INTO audit_logs (${COLUNAS}) VALUES ($1, $2, $3, $4, $5, $6, $7)`, [
      log.id,
      log.usuarioId,
      log.acao,
      log.entidade,
      log.entidadeId,
      JSON.stringify(log.metadata ?? {}),
      dbDateTime(log.criadoEm)
    ]);
    return log;
  }
}
