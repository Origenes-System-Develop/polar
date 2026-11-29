import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate } from "../../shared/middlewares/auth.middleware.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import type { Services } from "../../shared/services.js";

// Lista para os formularios e filtros: qualquer pessoa com acesso ao sistema consulta.
export function categoriasRoutes(services: Services): Router {
  const router = Router();

  router.use(rateLimit({ ...opcoesLimitePorUsuario(1000), keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido") }));
  router.use(authenticate(services.auth));
  router.get(
    "/",
    rateLimit(opcoesLimitePorUsuario(300)),
    asyncHandler(async (_req, res) => res.json({ data: await services.categorias.listAtivas() }))
  );

  return router;
}
