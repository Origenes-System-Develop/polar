import type { ResultadoNotificacao } from "../../shared/domain.js";

// Os avisos saem dentro do pedido de registro, e na Vercel ele tem 15 segundos (vercel.json). Com
// muitos alunos envolvidos, os envios vao em fila: alguns por vez e com prazo total.
export const ENVIOS_SIMULTANEOS = 5;
export const PRAZO_DOS_AVISOS_MS = 10_000;

export interface ResultadoDeEnvio {
  resultado: ResultadoNotificacao;
  erro?: unknown;
}

// Executa os envios na ordem dada. O que nao comecou dentro do prazo fica como nao enviado; o que
// estourou o prazo no meio conta como falha. Nunca rejeita.
export async function enviarEmFila(
  envios: Array<() => Promise<void>>,
  { simultaneos = ENVIOS_SIMULTANEOS, prazoMs = PRAZO_DOS_AVISOS_MS } = {}
): Promise<ResultadoDeEnvio[]> {
  const limite = Date.now() + prazoMs;
  const resultados: ResultadoDeEnvio[] = envios.map(() => ({ resultado: "NAO_ENVIADO" }));
  let proximo = 0;

  async function executar(envio: () => Promise<void>): Promise<ResultadoDeEnvio> {
    let relogio: NodeJS.Timeout | undefined;
    const estouro = new Promise<never>((_, rejeitar) => {
      relogio = setTimeout(() => rejeitar(new Error("prazo dos avisos esgotado")), Math.max(0, limite - Date.now()));
    });
    try {
      await Promise.race([envio(), estouro]);
      return { resultado: "ENVIADO" };
    } catch (erro) {
      return { resultado: "FALHOU", erro };
    } finally {
      clearTimeout(relogio);
    }
  }

  async function trabalhar(): Promise<void> {
    while (proximo < envios.length && Date.now() < limite) {
      const indice = proximo++;
      resultados[indice] = await executar(envios[indice]!);
    }
  }

  await Promise.all(Array.from({ length: Math.min(simultaneos, envios.length) }, trabalhar));
  return resultados;
}

// Resultado de um destinatario com varios enderecos: qualquer falha aparece; so e "enviado" se todos sairam.
export function juntarResultados(resultados: ResultadoNotificacao[]): ResultadoNotificacao {
  if (resultados.includes("FALHOU")) return "FALHOU";
  return resultados.length > 0 && resultados.every((r) => r === "ENVIADO") ? "ENVIADO" : "NAO_ENVIADO";
}
