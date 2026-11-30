import { createHmac, timingSafeEqual } from "node:crypto";

export const VALIDADE_CIENCIA_DIAS = 30;

// O que o banco guarda sobre o link de uma ocorrencia. Gerar um link novo troca o nonce, o que
// invalida o anterior, e recomeca o prazo.
export interface LinkCiencia {
  nonce: string;
  geradoEm: string | null;
}

// Aluno sem link proprio gravado: o do registro, que vence a partir da data da ocorrencia.
export const LINK_DO_REGISTRO: LinkCiencia = { nonce: "", geradoEm: null };

export function expiracaoCiencia(criadoEm: string, link: LinkCiencia): Date {
  return new Date(Date.parse(link.geradoEm ?? criadoEm) + VALIDADE_CIENCIA_DIAS * 24 * 60 * 60 * 1000);
}

// Chave propria dos links. Sem CIENCIA_SECRET no ambiente, deriva uma do segredo das sessoes:
// e outra chave, mas trocar o JWT_SECRET continua invalidando os links enviados.
export function segredoDaCiencia(cienciaSecret: string | undefined, jwtSecret: string): string {
  return cienciaSecret ?? createHmac("sha256", jwtSecret).update("polar-ciencia").digest("base64url");
}

// Link de ciencia do responsavel: /ciencia/<id>/<assinatura>. A assinatura cobre a ocorrencia, o
// aluno, a data de vencimento e o nonce, entao nao precisa de login e nao da para adivinhar nem
// esticar o prazo. O endereco nao diz qual e o aluno: a API descobre pela assinatura.
function assinar(ocorrenciaId: string, alunoId: string, segredo: string, expiraEm: Date, nonce: string): string {
  return createHmac("sha256", segredo)
    .update(`ciencia:${ocorrenciaId}:${alunoId}:${expiraEm.getTime()}:${nonce}`)
    .digest("base64url")
    .slice(0, 32);
}

export function caminhoCiencia(ocorrenciaId: string, alunoId: string, segredo: string, criadoEm: string, link: LinkCiencia): string {
  return `/ciencia/${ocorrenciaId}/${assinar(ocorrenciaId, alunoId, segredo, expiracaoCiencia(criadoEm, link), link.nonce)}`;
}

export function assinaturaCienciaValida(
  ocorrenciaId: string,
  alunoId: string,
  assinatura: string,
  segredo: string,
  criadoEm: string,
  link: LinkCiencia
): boolean {
  const esperada = Buffer.from(assinar(ocorrenciaId, alunoId, segredo, expiracaoCiencia(criadoEm, link), link.nonce));
  const recebida = Buffer.from(assinatura);
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}
