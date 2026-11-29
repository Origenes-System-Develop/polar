import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/app-error.js";
import type { TentativaLoginRepository } from "../database/repositories/tentativa-login.repository.js";

// So o resumo vai para o banco: a chave leva IP e e-mail, que nao precisam ser guardados.
const resumo = (chave: string): string => createHash("sha256").update(chave).digest("hex");

// Dois contadores: por IP + e-mail (impede forca bruta numa conta sem trancar a
// escola inteira que sai por um mesmo IP) e por IP (teto mais alto, contra varredura
// de varias contas). Os dois ficam no banco, para valer em todas as instancias serverless.
// O bloqueio forte da conta e outro (5 erros, 423, AuthService).
// escopo separa os contadores de outra rota que use o mesmo limite (recuperacao de senha).
export function loginRateLimit(
  tentativas: TentativaLoginRepository,
  maxPorConta = 20,
  maxPorIp = 200,
  windowMs = 15 * 60 * 1000,
  escopo = ""
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const ip = req.ip ?? "unknown";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const agora = new Date();

    const [porIp, porConta] = await Promise.all([
      tentativas.registrar(resumo(`${escopo}ip:${ip}`), agora, windowMs),
      tentativas.registrar(resumo(`${escopo}conta:${ip}|${email}`), agora, windowMs)
    ]);
    if (porIp > maxPorIp || porConta > maxPorConta) {
      next(new AppError("Muitas tentativas de login. Tente novamente mais tarde.", 429, "RATE_LIMITED"));
      return;
    }
    next();
  };
}
