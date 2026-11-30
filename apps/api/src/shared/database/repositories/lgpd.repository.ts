import type { DatabaseClient } from "../database.js";
import type { Incidente, SolicitacaoTitular } from "../../domain.js";

// Registros da LGPD que a escola precisa guardar: pedidos de titulares e incidentes. Nao se apagam.
export interface RegistroLgpdRepository<T extends { id: string }> {
  list(): Promise<T[]>;
  findById(id: string): Promise<T | null>;
  create(registro: T): Promise<T>;
  update(registro: T): Promise<T>;
}

export interface LgpdRepository {
  solicitacoes: RegistroLgpdRepository<SolicitacaoTitular>;
  incidentes: RegistroLgpdRepository<Incidente>;
}

class JsonRegistros<T extends { id: string }> implements RegistroLgpdRepository<T> {
  constructor(
    private readonly db: DatabaseClient,
    private readonly chave: "solicitacoes" | "incidentes"
  ) {}

  async list(): Promise<T[]> {
    return (await this.db.read())[this.chave] as unknown as T[];
  }

  async findById(id: string): Promise<T | null> {
    return (await this.list()).find((item) => item.id === id) ?? null;
  }

  async create(registro: T): Promise<T> {
    return this.db.transaction((state) => {
      (state[this.chave] as unknown as T[]).push(registro);
      return registro;
    });
  }

  async update(registro: T): Promise<T> {
    return this.db.transaction((state) => {
      const lista = state[this.chave] as unknown as T[];
      lista[lista.findIndex((item) => item.id === registro.id)] = registro;
      return registro;
    });
  }
}

export function createJsonLgpdRepository(db: DatabaseClient): LgpdRepository {
  return { solicitacoes: new JsonRegistros(db, "solicitacoes"), incidentes: new JsonRegistros(db, "incidentes") };
}
