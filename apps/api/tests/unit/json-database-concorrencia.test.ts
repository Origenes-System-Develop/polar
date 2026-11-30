import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { JsonDatabase } from "../../src/shared/database/database.js";

let pasta = "";

beforeAll(async () => {
  pasta = await fs.mkdtemp(path.join(os.tmpdir(), "polar-json-"));
});
afterAll(async () => {
  await fs.rm(pasta, { recursive: true, force: true });
});

describe("banco em arquivo com pedidos simultaneos", () => {
  // No Windows, trocar o arquivo enquanto ele esta sendo lido falha com EPERM: a leitura de uma
  // tela (que agora tambem anota a consulta) derrubava a requisicao com 500.
  it("leituras e gravacoes ao mesmo tempo nao falham e nenhuma gravacao se perde", async () => {
    const db = new JsonDatabase(path.join(pasta, "banco.json"));
    await db.transaction((state) => {
      state.configuracoes.enchimento = "x".repeat(500_000);
    });

    // Leitores insistentes, como varias telas abertas, enquanto as gravacoes acontecem.
    let gravando = true;
    const leitores = Array.from({ length: 8 }, async () => {
      while (gravando) await db.read();
    });
    const gravacoes = Array.from({ length: 60 }, (_, i) =>
      db.transaction((state) => {
        state.configuracoes[`chave${i}`] = String(i);
      })
    );
    await Promise.all(gravacoes).finally(() => {
      gravando = false;
    });
    await Promise.all(leitores);

    const chaves = Object.keys((await db.read()).configuracoes);
    expect(chaves).toHaveLength(61);
  }, 60_000);
});
