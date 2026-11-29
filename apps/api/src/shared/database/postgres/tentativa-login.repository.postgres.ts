import type { Pool } from "pg";
import type { TentativaLoginRepository } from "../repositories/tentativa-login.repository.js";

export class PostgresTentativaLoginRepository implements TentativaLoginRepository {
  constructor(private readonly pool: Pool) {}

  // Uma instrucao so: instancias simultaneas somam na mesma linha sem perder tentativa.
  async registrar(chave: string, agora: Date, janelaMs: number): Promise<number> {
    const { rows } = await this.pool.query<{ contagem: number }>(
      `INSERT INTO tentativas_login AS t (chave, contagem, expira_em) VALUES ($1, 1, $3)
       ON CONFLICT (chave) DO UPDATE SET
         contagem = CASE WHEN t.expira_em <= $2 THEN 1 ELSE t.contagem + 1 END,
         expira_em = CASE WHEN t.expira_em <= $2 THEN EXCLUDED.expira_em ELSE t.expira_em END
       RETURNING contagem`,
      [chave, agora, new Date(agora.getTime() + janelaMs)]
    );
    return rows[0]!.contagem;
  }
}
