import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { Permissao } from "../../shared/permissions/permissions.js";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate, authorize } from "../../shared/middlewares/auth.middleware.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import type { Services } from "../../shared/services.js";
import { EscolaController } from "./escola.controller.js";

export function escolaRoutes(services: Services): Router {
  const router = Router();
  const controller = new EscolaController(services);

  // Teto por IP para todo /api/escola, no mesmo formato de /auth (o CodeQL reconhece o limite no roteador).
  router.use(rateLimit({ ...opcoesLimitePorUsuario(1000), keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido") }));
  router.use(authenticate(services.auth));
  router.get("/", rateLimit(opcoesLimitePorUsuario(300)), asyncHandler(controller.dados));
  router.put("/", authorize(Permissao.GERENCIAR_CONFIGURACOES), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.renomear));
  router.put("/prazo-auditoria", authorize(Permissao.GERENCIAR_CONFIGURACOES), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.definirPrazoAuditoria));
  router.put("/prazo-guarda", authorize(Permissao.GERENCIAR_CONFIGURACOES), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.definirPrazoGuarda));
  router.put("/aviso-responsavel", authorize(Permissao.GERENCIAR_CONFIGURACOES), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.definirAvisoResponsavel));
  router.put("/privacidade", authorize(Permissao.GERENCIAR_CONFIGURACOES), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.definirPrivacidade));
  router.put("/consentimento", authorize(Permissao.GERENCIAR_CONFIGURACOES), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.definirConsentimento));
  router.put("/cursos-tecnicos", authorize(Permissao.GERENCIAR_CONFIGURACOES), rateLimit(opcoesLimitePorUsuario(30)), asyncHandler(controller.definirCursosTecnicos));

  return router;
}
