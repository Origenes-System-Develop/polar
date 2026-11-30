import type { Pool } from "pg";
import type { Categoria } from "../../domain.js";
import type { CategoriaRepository } from "../repositories/categoria.repository.js";
import { conflict } from "../../errors/app-error.js";

export class PostgresCategoriaRepository implements CategoriaRepository {
  constructor(private readonly pool: Pool) {}

  async listAtivas(): Promise<Categoria[]> {
    const { rows } = await this.pool.query<Categoria>(
      "SELECT id, nome, ativa FROM categorias_ocorrencia WHERE ativa ORDER BY ordem, nome"
    );
    return rows;
  }

  async listTodas(): Promise<Categoria[]> {
    const { rows } = await this.pool.query<Categoria>("SELECT id, nome, ativa FROM categorias_ocorrencia ORDER BY ordem, nome");
    return rows;
  }

  async criar(categoria: Categoria): Promise<Categoria> {
    try {
      await this.pool.query(
        `INSERT INTO categorias_ocorrencia (id, nome, ativa, ordem)
         VALUES ($1, $2, $3, (SELECT coalesce(max(ordem), 0) + 10 FROM categorias_ocorrencia))`,
        [categoria.id, categoria.nome, categoria.ativa]
      );
    } catch (erro) {
      // Duas pessoas criando o mesmo nome ao mesmo tempo.
      if ((erro as { code?: string }).code === "23505") throw conflict("Ja existe uma categoria com este nome.");
      throw erro;
    }
    return categoria;
  }

  async definirAtiva(id: string, ativa: boolean): Promise<Categoria | null> {
    const { rows } = await this.pool.query<Categoria>(
      "UPDATE categorias_ocorrencia SET ativa = $2 WHERE id = $1 RETURNING id, nome, ativa",
      [id, ativa]
    );
    return rows[0] ?? null;
  }
}
