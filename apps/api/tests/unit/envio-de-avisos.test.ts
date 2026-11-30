import { describe, expect, it } from "vitest";
import { enviarEmFila, juntarResultados } from "../../src/modules/ocorrencias/envio-de-avisos.js";

const depois = (ms: number) => new Promise<void>((pronto) => setTimeout(pronto, ms));

describe("fila de avisos por e-mail", () => {
  it("envia poucos por vez e devolve o resultado na ordem, sem rejeitar", async () => {
    let abertos = 0;
    let pico = 0;
    const envio = (falha: boolean) => async () => {
      pico = Math.max(pico, ++abertos);
      await depois(5);
      abertos -= 1;
      if (falha) throw new Error("recusado");
    };
    const resultados = await enviarEmFila([envio(false), envio(true), envio(false), envio(false), envio(false)], { simultaneos: 2 });
    expect(resultados.map((r) => r.resultado)).toEqual(["ENVIADO", "FALHOU", "ENVIADO", "ENVIADO", "ENVIADO"]);
    expect(pico).toBe(2);
  });

  it("respeita o prazo total: o que estourou falha e o que nao comecou fica sem envio", async () => {
    const inicio = Date.now();
    const lento = () => depois(500);
    const resultados = await enviarEmFila([lento, lento, lento], { simultaneos: 1, prazoMs: 40 });
    expect(Date.now() - inicio).toBeLessThan(400);
    expect(resultados.map((r) => r.resultado)).toEqual(["FALHOU", "NAO_ENVIADO", "NAO_ENVIADO"]);
  });

  it("junta o resultado de varios enderecos de um destinatario", () => {
    expect(juntarResultados([])).toBe("NAO_ENVIADO");
    expect(juntarResultados(["ENVIADO", "ENVIADO"])).toBe("ENVIADO");
    expect(juntarResultados(["ENVIADO", "FALHOU"])).toBe("FALHOU");
    expect(juntarResultados(["ENVIADO", "NAO_ENVIADO"])).toBe("NAO_ENVIADO");
  });
});
