import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/app-error.js";

const SO_LEITURA = new Set(["GET", "HEAD", "OPTIONS"]);

function hostDa(origem: string): string | null {
  try {
    return new URL(origem).host;
  } catch {
    return null;
  }
}

// Defesa contra CSRF da sessao em cookie, junto com o SameSite=Strict: escrita pedida por uma pagina
// de outra origem e recusada. Cliente sem o cabecalho Origin (curl, roteiro de testes) nao e um
// navegador carregando o cookie de outra pessoa.
export function conferirOrigem(origensPermitidas: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const origem = req.headers.origin;
    if (SO_LEITURA.has(req.method) || !origem || origensPermitidas.includes(origem) || hostDa(origem) === req.headers.host) {
      next();
      return;
    }
    next(new AppError("Origem nao permitida.", 403, "ORIGEM_NAO_PERMITIDA"));
  };
}
