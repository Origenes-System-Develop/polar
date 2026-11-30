import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate } from "../../shared/middlewares/auth.middleware.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import { loginRateLimit } from "../../shared/middlewares/login-rate-limit.js";
import { LimiteNoBanco } from "../../shared/middlewares/limite-no-banco.js";
import type { Services } from "../../shared/services.js";
import { AuthController } from "./auth.controller.js";

export function authRoutes(services: Services): Router {
  const router = Router();
  const controller = new AuthController(services);

  // Os limites de /auth contam no banco: valem para todas as instancias.
  const noBanco = (nome: string) => new LimiteNoBanco(services.tentativasLogin, `auth-${nome}`);

  // Teto por IP para todas as rotas de /auth (login tem o proprio limite, mais apertado).
  router.use(
    rateLimit({ ...opcoesLimitePorUsuario(1000), keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido"), store: noBanco("ip") })
  );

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
  router.get("/me", authenticate(services.auth, { permitirTrocaPendente: true }), rateLimit({ ...opcoesLimitePorUsuario(300), store: noBanco("me") }), asyncHandler(controller.me));
  router.patch("/avatar", authenticate(services.auth), rateLimit({ ...opcoesLimitePorUsuario(30), store: noBanco("avatar") }), asyncHandler(controller.avatar));
  router.post("/alterar-senha", authenticate(services.auth, { permitirTrocaPendente: true }), rateLimit({ ...opcoesLimitePorUsuario(10), store: noBanco("senha") }), asyncHandler(controller.alterarSenha));

  router.post("/sair", authenticate(services.auth, { permitirTrocaPendente: true }), rateLimit({ ...opcoesLimitePorUsuario(30), store: noBanco("sair") }), asyncHandler(controller.sair));

  return router;
}
