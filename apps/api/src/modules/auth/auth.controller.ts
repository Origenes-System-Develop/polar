import type { Request, Response } from "express";
import { z } from "zod";
import { badRequest } from "../../shared/errors/app-error.js";
import { senhaSchema } from "../../shared/validation/senha.js";
import type { Services } from "../../shared/services.js";
import { apagarCookieSessao, gravarCookieSessao } from "../../shared/sessao.js";
import type { LoginResult } from "./auth.types.js";
import { avatarSchema } from "./avatar.js";

export const loginSchema = z.object({
  email: z.string().trim().min(1, "E-mail e obrigatorio."),
  senha: z.string().min(1, "Senha e obrigatoria.")
});

export const changePasswordSchema = z.object({
  senhaAtual: z.string().min(1),
  novaSenha: senhaSchema
});

export const esqueciSenhaSchema = z.object({
  email: z.string().trim().min(1, "E-mail e obrigatorio.").max(160)
});

export const redefinirSenhaSchema = z.object({
  token: z.string().min(20).max(100),
  novaSenha: senhaSchema
});

export class AuthController {
  constructor(private readonly services: Services) {}

  login = async (req: Request, res: Response): Promise<Response> => {
    const body = loginSchema.parse(req.body);
    return this.abrirSessao(res, await this.services.auth.login(body.email, body.senha));
  };

  esqueciSenha = async (req: Request, res: Response): Promise<Response> => {
    const { email } = esqueciSenhaSchema.parse(req.body);
    await this.services.recuperacao.solicitar(email);
    return res.status(204).end();
  };

  redefinirSenha = async (req: Request, res: Response): Promise<Response> => {
    const { token, novaSenha } = redefinirSenhaSchema.parse(req.body);
    await this.services.recuperacao.redefinir(token, novaSenha);
    return res.status(204).end();
  };

  sair = async (req: Request, res: Response): Promise<Response> => {
    const usuario = req.usuario;
    if (!usuario) {
      throw badRequest("Usuario autenticado nao encontrado.");
    }
    await this.services.auth.sair(usuario.id);
    apagarCookieSessao(res, this.services.auth.cookieSeguro);
    return res.status(204).end();
  };

  me = async (req: Request, res: Response): Promise<Response> => {
    return res.json({ user: req.usuario });
  };

  avatar = async (req: Request, res: Response): Promise<Response> => {
    const usuario = req.usuario;
    if (!usuario) {
      throw badRequest("Usuario autenticado nao encontrado.");
    }
    const body = avatarSchema.parse(req.body);
    return res.json({ user: await this.services.auth.atualizarAvatar(usuario.id, body) });
  };

  alterarSenha = async (req: Request, res: Response): Promise<Response> => {
    const usuario = req.usuario;
    if (!usuario) {
      throw badRequest("Usuario autenticado nao encontrado.");
    }

    const body = changePasswordSchema.parse(req.body);
    return this.abrirSessao(res, await this.services.auth.alterarSenha(usuario.id, body.senhaAtual, body.novaSenha));
  };

  // O token vai so no cookie: o corpo leva apenas o usuario.
  private abrirSessao(res: Response, { token, expiraEm, user }: LoginResult): Response {
    gravarCookieSessao(res, token, expiraEm, this.services.auth.cookieSeguro);
    return res.json({ user });
  }
}
