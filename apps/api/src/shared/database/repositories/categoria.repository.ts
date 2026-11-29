import type { DatabaseClient } from "../database.js";
import type { Categoria } from "../../domain.js";

export interface CategoriaRepository {
  // So as ativas, na ordem em que aparecem no formulario.
  listAtivas(): Promise<Categoria[]>;
}

export class JsonCategoriaRepository implements CategoriaRepository {
  constructor(private readonly db: DatabaseClient) {}

  async listAtivas(): Promise<Categoria[]> {
    const state = await this.db.read();
    return state.categorias.filter((categoria) => categoria.ativa);
  }
}
