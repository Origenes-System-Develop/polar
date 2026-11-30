import { createHash } from "node:crypto";
import type { Options, Store } from "express-rate-limit";
import type { TentativaLoginRepository } from "../database/repositories/tentativa-login.repository.js";

// Contador do express-rate-limit no banco, para valer em todas as instancias da API. Vai so o
// resumo da chave, que leva IP ou id da conta.
export class LimiteNoBanco implements Store {
  readonly localKeys = false;
  private janelaMs = 15 * 60 * 1000;

  constructor(
    private readonly tentativas: TentativaLoginRepository,
    readonly prefix: string
  ) {}

  init(options: Options): void {
    this.janelaMs = options.windowMs;
  }

  async increment(key: string) {
    const chave = createHash("sha256").update(`${this.prefix}:${key}`).digest("hex");
    const agora = new Date();
    const totalHits = await this.tentativas.registrar(chave, agora, this.janelaMs);
    // O repositorio so devolve a contagem: o fim da janela informado no cabecalho e o maximo dela.
    return { totalHits, resetTime: new Date(agora.getTime() + this.janelaMs) };
  }

  // Sem uso: todo pedido conta (nao ha skipSuccessfulRequests) e a janela vence sozinha.
  decrement(): void {}

  resetKey(): void {}
}
