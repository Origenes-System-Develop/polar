import { createHash, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import { notFound, unauthorized } from "../../shared/errors/app-error.js";
import type { Services } from "../../shared/services.js";

const resumo = (valor: string) => createHash("sha256").update(valor).digest();

// Tarefas chamadas pelo agendador da Vercel (vercel.json, "crons"), que manda
// "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET no ambiente, a rota nao existe.
export function tarefasRoutes(services: Services, cronSecret: string | undefined): Router {
  const router = Router();

  router.use(rateLimit({ ...opcoesLimitePorUsuario(20), keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido") }));
  router.get(
    "/prazo-de-guarda",
    asyncHandler(async (req, res) => {
      if (!cronSecret) throw notFound("Rota nao encontrada.");
      if (!timingSafeEqual(resumo(req.headers.authorization ?? ""), resumo(`Bearer ${cronSecret}`))) {
        throw unauthorized("Tarefa nao autorizada.");
      }
      res.json({ data: await services.lgpd.aplicarPrazoDeGuarda() });
    })
  );

  return router;
}
