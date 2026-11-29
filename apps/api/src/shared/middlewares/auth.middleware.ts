import type { NextFunction, Request, Response } from "express";
import { AppError, forbidden, unauthorized } from "../errors/app-error.js";
import { type Permissao, possuiPermissao } from "../permissions/permissions.js";
import { apagarCookieSessao, lerCookieSessao } from "../sessao.js";
import type { AuthService } from "../../modules/auth/auth.service.js";

// A sessao vem do cookie e e conferida no banco a cada requisicao: conta desativada, senha trocada
// ou papel mudado valem na hora, sem cache.
// Conta com senha provisoria so alcanca as rotas marcadas com permitirTrocaPendente
// (ver quem sou, trocar a senha e sair); todas as demais respondem 403 ate a troca.
export function authenticate(auth: AuthService, opcoes: { permitirTrocaPendente?: boolean } = {}) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = lerCookieSessao(req);
    if (!token) {
      next(unauthorized("Sessao ausente."));
      return;
    }

    try {
      const usuario = await auth.validarSessao(token);
      if (usuario.precisaTrocarSenha && !opcoes.permitirTrocaPendente) {
        next(new AppError("Troque a senha provisoria para continuar.", 403, "TROCA_SENHA_OBRIGATORIA"));
        return;
      }

      req.usuario = usuario;
      next();
    } catch (error) {
      // So a sessao recusada apaga o cookie; banco fora do ar segue como 500, sem derrubar ninguem.
      if (error instanceof AppError && error.statusCode === 401) apagarCookieSessao(res, auth.cookieSeguro);
      next(error);
    }
  };
}

export function authorize(...permissoes: Permissao[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const usuario = req.usuario;
    if (!usuario) {
      next(unauthorized());
      return;
    }

    const autorizado = permissoes.some((permissao) => possuiPermissao(usuario.papel, permissao));
    if (!autorizado) {
      next(forbidden());
      return;
    }

    next();
  };
}
