import type { DatabaseClient } from "../database.js";
import type { Falta } from "../../domain.js";
import { conflict } from "../../errors/app-error.js";

export const FALTA_REPETIDA = "Ja existe falta registrada para este aluno nesta data.";

export interface FaltaRepository {
  create(falta: Falta): Promise<Falta>;
  listByAluno(alunoId: string): Promise<Falta[]>;
}

export class JsonFaltaRepository implements FaltaRepository {
  constructor(private readonly db: DatabaseClient) {}

  // Mesma regra da restricao uq_faltas_aluno_data do PostgreSQL. Dentro da transacao,
  // que roda uma por vez: duas requisicoes simultaneas nao passam juntas.
  async create(falta: Falta): Promise<Falta> {
    return this.db.transaction((state) => {
      if (state.faltas.some((f) => f.alunoId === falta.alunoId && f.data === falta.data)) {
        throw conflict(FALTA_REPETIDA);
      }
      state.faltas.push(falta);
      return falta;
    });
  }

  async listByAluno(alunoId: string): Promise<Falta[]> {
    const state = await this.db.read();
    return state.faltas.filter((falta) => falta.alunoId === alunoId);
  }
}
