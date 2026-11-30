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
    return { totalHits: await this.tentativas.registrar(chave, new Date(), this.janelaMs), resetTime: undefined };
  }

  // Sem uso: todo pedido conta (nao ha skipSuccessfulRequests) e a janela vence sozinha.
  decrement(): void {}

  resetKey(): void {}
}
