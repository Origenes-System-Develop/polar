import type { DatabaseClient } from "../database.js";
import type { Categoria } from "../../domain.js";
import { conflict } from "../../errors/app-error.js";

export interface CategoriaRepository {
  // So as ativas, na ordem em que aparecem no formulario.
  listAtivas(): Promise<Categoria[]>;
  listTodas(): Promise<Categoria[]>;
  // Entra no fim da lista.
  criar(categoria: Categoria): Promise<Categoria>;
  definirAtiva(id: string, ativa: boolean): Promise<Categoria | null>;
  definirExigePapel(id: string, exigePapelAluno: boolean): Promise<Categoria | null>;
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
    // Mesma regra de uq_categorias_nome no PostgreSQL.
    return this.db.transaction((state) => {
      if (state.categorias.some((item) => item.nome === categoria.nome)) {
        throw conflict("Ja existe uma categoria com este nome.");
      }
      state.categorias.push(categoria);
      return categoria;
    });
  }

  async definirAtiva(id: string, ativa: boolean): Promise<Categoria | null> {
    return this.alterar(id, { ativa });
  }

  async definirExigePapel(id: string, exigePapelAluno: boolean): Promise<Categoria | null> {
    return this.alterar(id, { exigePapelAluno });
  }

  private alterar(id: string, dados: Partial<Categoria>): Promise<Categoria | null> {
    return this.db.transaction((state) => {
      const categoria = state.categorias.find((item) => item.id === id);
      return categoria ? Object.assign(categoria, dados) : null;
    });
  }
}
