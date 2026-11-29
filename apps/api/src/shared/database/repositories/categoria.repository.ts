import type { DatabaseClient } from "../database.js";
import type { Categoria } from "../../domain.js";

export interface CategoriaRepository {
  // So as ativas, na ordem em que aparecem no formulario.
  listAtivas(): Promise<Categoria[]>;
  listTodas(): Promise<Categoria[]>;
  // Entra no fim da lista.
  criar(categoria: Categoria): Promise<Categoria>;
  definirAtiva(id: string, ativa: boolean): Promise<Categoria | null>;
}

export class JsonCategoriaRepository implements CategoriaRepository {
  constructor(private readonly db: DatabaseClient) {}

  async listAtivas(): Promise<Categoria[]> {
    return (await this.listTodas()).filter((categoria) => categoria.ativa);
  }

  async listTodas(): Promise<Categoria[]> {
    return (await this.db.read()).categorias;
  }

  async criar(categoria: Categoria): Promise<Categoria> {
    return this.db.transaction((state) => {
      state.categorias.push(categoria);
      return categoria;
    });
  }

  async definirAtiva(id: string, ativa: boolean): Promise<Categoria | null> {
    return this.db.transaction((state) => {
      const categoria = state.categorias.find((item) => item.id === id);
      if (!categoria) return null;
      categoria.ativa = ativa;
      return categoria;
    });
  }
}
