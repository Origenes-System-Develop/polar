import { describe, expect, it } from "vitest";
import { trocarMencoes } from "../../src/shared/utils/mencoes.js";

const trocar = (texto: string, ...termos: string[]) => trocarMencoes(texto, termos, "X");

describe("mencoes a uma pessoa em texto livre", () => {
  it("ignora maiusculas, acentos, acento decomposto e espacos repetidos", () => {
    expect(trocar("JOAO  da silva e Joa\u0303o da Silva", "João da Silva")).toBe("X e X");
  });

  it("nao troca pedaco de outra palavra nem termo curto demais", () => {
    expect(trocar("Ana comeu banana com a Anabela", "Ana")).toBe("X comeu banana com a Anabela");
    expect(trocar("Jo chegou", "Jo")).toBe("Jo chegou");
  });

  it("trata a matricula como texto, sem virar expressao regular", () => {
    expect(trocar("matricula 12.3 (ativo) e 1203", "12.3")).toBe("matricula X (ativo) e 1203");
  });
});
