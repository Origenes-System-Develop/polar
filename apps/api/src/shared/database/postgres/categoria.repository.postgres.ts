import type { Pool } from "pg";
import type { Categoria } from "../../domain.js";
import type { CategoriaRepository } from "../repositories/categoria.repository.js";
import { conflict } from "../../errors/app-error.js";

const COLUNAS = 'id, nome, ativa, exige_papel_aluno AS "exigePapelAluno"';

export class PostgresCategoriaRepository implements CategoriaRepository {
  constructor(private readonly pool: Pool) {}

  async listAtivas(): Promise<Categoria[]> {
    const { rows } = await this.pool.query<Categoria>(
      `SELECT ${COLUNAS} FROM categorias_ocorrencia WHERE ativa ORDER BY ordem, nome`
    );
    return rows;
  }

  async listTodas(): Promise<Categoria[]> {
    const { rows } = await this.pool.query<Categoria>(`SELECT ${COLUNAS} FROM categorias_ocorrencia ORDER BY ordem, nome`);
    return rows;
  }

  async criar(categoria: Categoria): Promise<Categoria> {
    try {
      await this.pool.query(
        `INSERT INTO categorias_ocorrencia (id, nome, ativa, ordem, exige_papel_aluno)
         VALUES ($1, $2, $3, (SELECT coalesce(max(ordem), 0) + 10 FROM categorias_ocorrencia), $4)`,
        [categoria.id, categoria.nome, categoria.ativa, categoria.exigePapelAluno]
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
      `UPDATE categorias_ocorrencia SET ativa = $2 WHERE id = $1 RETURNING ${COLUNAS}`,
      [id, ativa]
    );
    return rows[0] ?? null;
  }

  async definirExigePapel(id: string, exigePapelAluno: boolean): Promise<Categoria | null> {
    const { rows } = await this.pool.query<Categoria>(
      `UPDATE categorias_ocorrencia SET exige_papel_aluno = $2 WHERE id = $1 RETURNING ${COLUNAS}`,
      [id, exigePapelAluno]
    );
    return rows[0] ?? null;
  }
}
