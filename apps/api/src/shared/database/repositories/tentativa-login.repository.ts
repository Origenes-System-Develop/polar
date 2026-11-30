import type { DatabaseClient } from "../database.js";

export interface TentativaLoginRepository {
  // Soma uma tentativa na chave e devolve o total da janela atual. Janela vencida recomeca em 1.
  registrar(chave: string, agora: Date, janelaMs: number): Promise<number>;
}

export class JsonTentativaLoginRepository implements TentativaLoginRepository {
  constructor(private readonly db: DatabaseClient) {}

  async registrar(chave: string, agora: Date, janelaMs: number): Promise<number> {
    return this.db.transaction((state) => {
      // No PostgreSQL quem apaga as vencidas e o pg_cron (docs/deploy/supabase.md).
      for (const [outra, janela] of Object.entries(state.tentativasLogin)) {
        if (new Date(janela.expiraEm) <= agora) delete state.tentativasLogin[outra];
      }
      const janela = state.tentativasLogin[chave] ?? {
        contagem: 0,
        expiraEm: new Date(agora.getTime() + janelaMs).toISOString()
      };
      janela.contagem += 1;
      state.tentativasLogin[chave] = janela;
      return janela.contagem;
    });
  }
}
