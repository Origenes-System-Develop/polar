import type { Pool } from "pg";
import type { PedidoRecuperacao, RecuperacaoSenhaRepository } from "../repositories/recuperacao-senha.repository.js";
import { dbDateTime, isoFromDbRequired } from "./postgres-client.js";

export class PostgresRecuperacaoSenhaRepository implements RecuperacaoSenhaRepository {
  constructor(private readonly pool: Pool) {}

  async guardar(pedido: PedidoRecuperacao): Promise<void> {
    // Uma linha por pessoa: o pedido novo toma o lugar do anterior.
    await this.pool.query(
      `INSERT INTO recuperacao_senha (usuario_id, token_hash, versao_token, expira_em) VALUES ($1, $2, $3, $4)
       ON CONFLICT (usuario_id) DO UPDATE SET
         token_hash = EXCLUDED.token_hash, versao_token = EXCLUDED.versao_token, expira_em = EXCLUDED.expira_em`,
      [pedido.usuarioId, pedido.tokenHash, pedido.versaoToken, dbDateTime(pedido.expiraEm)]
    );
  }

  async consumir(tokenHash: string, agora: Date): Promise<PedidoRecuperacao | null> {
    const { rows } = await this.pool.query<{ usuario_id: string; versao_token: number; expira_em: Date }>(
      "DELETE FROM recuperacao_senha WHERE token_hash = $1 AND expira_em > $2 RETURNING usuario_id, versao_token, expira_em",
      [tokenHash, agora]
    );
    const row = rows[0];
    return row
      ? { tokenHash, usuarioId: row.usuario_id, versaoToken: row.versao_token, expiraEm: isoFromDbRequired(row.expira_em) }
      : null;
  }
}
