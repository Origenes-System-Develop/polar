import type { Pool } from "pg";
import type { Categoria } from "../../domain.js";
import type { CategoriaRepository } from "../repositories/categoria.repository.js";

export class PostgresCategoriaRepository implements CategoriaRepository {
  constructor(private readonly pool: Pool) {}

  async listAtivas(): Promise<Categoria[]> {
    const { rows } = await this.pool.query<Categoria>(
      "SELECT id, nome, ativa FROM categorias_ocorrencia WHERE ativa ORDER BY ordem, nome"
    );
    return rows;
  }
}
