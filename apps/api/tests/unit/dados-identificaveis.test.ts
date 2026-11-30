import { describe, expect, it } from "vitest";
import { detectarDadosIdentificaveis } from "../../src/modules/ocorrencias/moderacao/dados-identificaveis.js";

const achar = (texto: string) => detectarDadosIdentificaveis([texto]);

describe("dados que identificam alguem no texto livre", () => {
  it.each([
    ["CPF 123.456.789-09", "CPF"],
    ["documento 123456789-09", "CPF"],
    ["ligar para (11) 90000-0000", "telefone"],
    ["ligar para 91234-5678", "telefone"],
    ["recado em 3322-1100", "telefone"],
    ["numero 11912345678", "telefone"],
    ["escreveu para mae.teste@exemplo.com ontem", "e-mail"],
    ["entregou o Laudo hoje", "laudo"],
    ["CID F90 anotado", "cid"],
    ["sem diagnóstico fechado", "diagnostico"]
  ])("%s", (texto, tipo) => {
    expect(achar(texto)).toContain(tipo);
  });

  it.each([
    "Chegou atrasado na aula de matematica do 3º ano.",
    "Ocorreu no periodo 2025-2026, as 10:30, sala 12.",
    "Foi a cidade e voltou decidido a pedir desculpas.",
    "Matricula 2026001 conferida."
  ])("nao avisa em: %s", (texto) => {
    expect(achar(texto)).toEqual([]);
  });
});
