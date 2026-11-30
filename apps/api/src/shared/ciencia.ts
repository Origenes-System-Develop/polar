import { createHmac, timingSafeEqual } from "node:crypto";

export const VALIDADE_CIENCIA_DIAS = 30;

// O que o banco guarda sobre o link de uma ocorrencia. Gerar um link novo troca o nonce, o que
// invalida o anterior, e recomeca o prazo.
export interface LinkCiencia {
  nonce: string;
  geradoEm: string | null;
}

export function expiracaoCiencia(criadoEm: string, link: LinkCiencia): Date {
  return new Date(Date.parse(link.geradoEm ?? criadoEm) + VALIDADE_CIENCIA_DIAS * 24 * 60 * 60 * 1000);
}

// Chave propria dos links. Sem CIENCIA_SECRET no ambiente, deriva uma do segredo das sessoes:
// e outra chave, mas trocar o JWT_SECRET continua invalidando os links enviados.
export function segredoDaCiencia(cienciaSecret: string | undefined, jwtSecret: string): string {
  return cienciaSecret ?? createHmac("sha256", jwtSecret).update("polar-ciencia").digest("base64url");
}

// Link de ciencia do responsavel: /ciencia/<id>/<assinatura>. A assinatura cobre o id, a data de
// vencimento e o nonce, entao nao precisa de login e nao da para adivinhar nem esticar o prazo.
function assinar(ocorrenciaId: string, segredo: string, expiraEm: Date, nonce: string): string {
  return createHmac("sha256", segredo)
    .update(`ciencia:${ocorrenciaId}:${expiraEm.getTime()}:${nonce}`)
    .digest("base64url")
    .slice(0, 32);
}

export function caminhoCiencia(ocorrenciaId: string, segredo: string, criadoEm: string, link: LinkCiencia): string {
  return `/ciencia/${ocorrenciaId}/${assinar(ocorrenciaId, segredo, expiracaoCiencia(criadoEm, link), link.nonce)}`;
}

export function assinaturaCienciaValida(
  ocorrenciaId: string,
  assinatura: string,
  segredo: string,
  criadoEm: string,
  link: LinkCiencia
): boolean {
  const esperada = Buffer.from(assinar(ocorrenciaId, segredo, expiracaoCiencia(criadoEm, link), link.nonce));
  const recebida = Buffer.from(assinatura);
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}
