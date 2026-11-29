// Troca as mencoes a uma pessoa (nome, matricula) num texto livre, sem diferenciar maiusculas nem
// acentos. E busca de texto: nao pega abreviacao, apelido nem erro de digitacao.
const SEM_ACENTO = (texto: string): string => texto.normalize("NFD").replace(/\p{M}/gu, "");

// Cada letra aceita as formas acentuadas, compostas ou decompostas pelo teclado.
const VARIANTES: Record<string, string> = {
  a: "aàáâãäå",
  c: "cç",
  e: "eèéêë",
  i: "iìíîï",
  n: "nñ",
  o: "oòóôõö",
  u: "uùúûü",
  y: "yýÿ"
};

function padraoDe(termo: string): string {
  return SEM_ACENTO(termo)
    .trim()
    .split(/\s+/)
    .map((palavra) =>
      [...palavra]
        .map((letra) => {
          const variantes = VARIANTES[letra.toLowerCase()];
          return `${variantes ? `[${variantes}]` : letra.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\p{M}*`;
        })
        .join("")
    )
    .join("\\s+");
}

export function trocarMencoes(texto: string, termos: string[], substituto: string): string {
  // Termo muito curto trocaria pedacos de frase que nao identificam ninguem.
  const padroes = termos.filter((termo) => termo.trim().length >= 3).map(padraoDe);
  if (!padroes.length) return texto;
  // Os limites evitam trocar o nome no meio de outra palavra ("Ana" em "Banana").
  const busca = new RegExp(`(?<![\\p{L}\\p{N}])(?:${padroes.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return texto.replace(busca, substituto);
}

// O mesmo em todos os textos de um valor JSON (metadados da auditoria).
export function trocarMencoesEmValor(valor: unknown, termos: string[], substituto: string): unknown {
  if (typeof valor === "string") return trocarMencoes(valor, termos, substituto);
  if (Array.isArray(valor)) return valor.map((item) => trocarMencoesEmValor(item, termos, substituto));
  if (valor && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor).map(([chave, item]) => [chave, trocarMencoesEmValor(item, termos, substituto)])
    );
  }
  return valor;
}
