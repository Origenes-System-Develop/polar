// Segundo aviso da moderacao: texto com dado que identifica alguem ou fala de saude. E aviso, nao
// bloqueio (ha falso positivo): quem registra revisa e pode confirmar.

// Lista editavel pela coordenacao, como a de termos ofensivos. Sem acento e em minusculas.
export const PALAVRAS_SENSIVEIS = ["laudo", "laudos", "cid", "diagnostico", "diagnosticos", "atestado", "atestados"];

const PADROES: Array<{ tipo: string; padrao: RegExp }> = [
  { tipo: "CPF", padrao: /(?<!\d)\d{3}\.\d{3}\.\d{3}-?\d{2}(?!\d)|(?<!\d)\d{9}-\d{2}(?!\d)/ },
  // Com DDD entre parenteses, celular comecando por 9, numero com hifen ou 10 a 11 digitos
  // seguidos. Intervalo de anos ("2025-2026") nao conta.
  {
    tipo: "telefone",
    padrao: /\(\d{2}\)\s?\d{4,5}[-\s]?\d{4}|(?<!\d)9\d{4}[-\s]?\d{4}(?!\d)|(?<!\d)(?!(?:19|20)\d\d-(?:19|20)\d\d)\d{4}-\d{4}(?!\d)|(?<!\d)\d{10,11}(?!\d)/
  },
  { tipo: "e-mail", padrao: /[\p{L}\d._%+-]+@[\p{L}\d-]+\.[\p{L}\d.-]+/u }
];

// Devolve os tipos encontrados, sem repetir o dado em si.
export function detectarDadosIdentificaveis(textos: string[]): string[] {
  const texto = textos.join("\n");
  const palavras = new Set(
    texto
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
  );
  const achados = PADROES.filter(({ padrao }) => padrao.test(texto)).map(({ tipo }) => tipo);
  return [...achados, ...PALAVRAS_SENSIVEIS.filter((palavra) => palavras.has(palavra))];
}
