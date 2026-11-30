import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import type { Services } from "../../shared/services.js";
import { LimiteNoBanco } from "../../shared/middlewares/limite-no-banco.js";
import { pedidoPublicoSchema } from "../lgpd/lgpd.types.js";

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

  // Poucos pedidos por endereco, contados no banco (vale em todas as instancias).
  router.post(
    "/solicitacoes",
    rateLimit({
      ...opcoesLimitePorUsuario(5, 60 * 60 * 1000),
      keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido"),
      store: new LimiteNoBanco(services.tentativasLogin, "pedido-publico")
    }),
    asyncHandler(async (req, res) =>
      res.status(201).json({ data: await services.lgpd.registrarPedidoPublico(pedidoPublicoSchema.parse(req.body)) })
    )
  );

  return router;
}
