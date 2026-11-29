import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate } from "../../shared/middlewares/auth.middleware.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import { loginRateLimit } from "../../shared/middlewares/login-rate-limit.js";
import type { Services } from "../../shared/services.js";
import { AuthController } from "./auth.controller.js";

export function authRoutes(services: Services): Router {
  const router = Router();
  const controller = new AuthController(services);

  // Teto por IP para todas as rotas de /auth (login tem o proprio limite, mais apertado).
  router.use(rateLimit({ ...opcoesLimitePorUsuario(1000), keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido") }));

  // Poucos pedidos por conta e por IP: cada um pode mandar um e-mail.
  router.post(
    "/esqueci-senha",
    loginRateLimit(services.tentativasLogin, 3, 20, 15 * 60 * 1000, "recuperacao:"),
    asyncHandler(controller.esqueciSenha)
  );
  router.post(
    "/redefinir-senha",
    loginRateLimit(services.tentativasLogin, 20, 40, 15 * 60 * 1000, "redefinicao:"),
    asyncHandler(controller.redefinirSenha)
  );
  router.post("/login", loginRateLimit(services.tentativasLogin), asyncHandler(controller.login));
  router.get("/me", authenticate(services.auth, { permitirTrocaPendente: true }), rateLimit(opcoesLimitePorUsuario(300)), asyncHandler(controller.me));
  router.patch("/avatar", authenticate(services.auth), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.avatar));
  router.post("/alterar-senha", authenticate(services.auth, { permitirTrocaPendente: true }), rateLimit(opcoesLimitePorUsuario(10)), asyncHandler(controller.alterarSenha));

  router.post("/sair", authenticate(services.auth, { permitirTrocaPendente: true }), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.sair));

  return router;
}
