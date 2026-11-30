import type { DatabaseClient } from "../database.js";

export interface PedidoRecuperacao {
  // So o resumo SHA-256 do token: quem ler o banco nao consegue usar o link.
  tokenHash: string;
  usuarioId: string;
  // Versao de sessao no momento do pedido: se mudar (senha trocada, conta desativada), o link cai.
  versaoToken: number;
  expiraEm: string;
}

export interface RecuperacaoSenhaRepository {
  /** Grava o pedido e descarta o anterior da mesma pessoa. */
  guardar(pedido: PedidoRecuperacao): Promise<void>;
  /** Devolve e apaga o pedido ainda no prazo: cada link vale uma vez. */
  consumir(tokenHash: string, agora: Date): Promise<PedidoRecuperacao | null>;
}

export class JsonRecuperacaoSenhaRepository implements RecuperacaoSenhaRepository {
  constructor(private readonly db: DatabaseClient) {}

  async guardar(pedido: PedidoRecuperacao): Promise<void> {
    await this.db.transaction((state) => {
      state.recuperacoesSenha = [...state.recuperacoesSenha.filter((item) => item.usuarioId !== pedido.usuarioId), pedido];
    });
  }

  async consumir(tokenHash: string, agora: Date): Promise<PedidoRecuperacao | null> {
    return this.db.transaction((state) => {
      const pedido = state.recuperacoesSenha.find((item) => item.tokenHash === tokenHash && new Date(item.expiraEm) > agora);
      if (!pedido) return null;
      state.recuperacoesSenha = state.recuperacoesSenha.filter((item) => item !== pedido);
      return pedido;
    });
  }
}
