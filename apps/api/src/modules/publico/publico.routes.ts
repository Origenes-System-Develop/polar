import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import type { Services } from "../../shared/services.js";

// Sem login: so o que a pagina de privacidade precisa mostrar a qualquer visitante.
export function publicoRoutes(services: Services): Router {
  const router = Router();

  router.use(rateLimit({ ...opcoesLimitePorUsuario(300), keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido") }));
  router.get(
    "/escola",
    asyncHandler(async (_req, res) =>
      res.json({ data: { ...(await services.escola.publico()), recuperacaoPorEmail: services.recuperacao.disponivel } })
    )
  );

  return router;
}
