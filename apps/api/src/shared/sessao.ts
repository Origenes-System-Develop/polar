import type { CookieOptions, Request, Response } from "express";

export const COOKIE_SESSAO = "polar_sessao";

// httpOnly: nenhum script da pagina le o token. SameSite=Strict: o navegador nao o manda em
// requisicao vinda de outro site. path /api: so a API recebe. Secure so em producao, porque o
// desenvolvimento roda em http.
function opcoesCookie(seguro: boolean): CookieOptions {
  return { httpOnly: true, secure: seguro, sameSite: "strict", path: "/api" };
}

export function gravarCookieSessao(res: Response, token: string, expiraEm: Date, seguro: boolean): void {
  res.cookie(COOKIE_SESSAO, token, { ...opcoesCookie(seguro), expires: expiraEm });
}

export function apagarCookieSessao(res: Response, seguro: boolean): void {
  res.clearCookie(COOKIE_SESSAO, opcoesCookie(seguro));
}

export function lerCookieSessao(req: Request): string | null {
  for (const parte of (req.headers.cookie ?? "").split(";")) {
    const [nome, ...resto] = parte.split("=");
    if (nome?.trim() === COOKIE_SESSAO) return resto.join("=").trim() || null;
  }
  return null;
}
