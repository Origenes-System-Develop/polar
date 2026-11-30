import { Router } from "express";
import { Permissao } from "../../shared/permissions/permissions.js";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate, authorize } from "../../shared/middlewares/auth.middleware.js";
import type { Services } from "../../shared/services.js";
import { AlunosController } from "./alunos.controller.js";

export function alunosRoutes(services: Services): Router {
  const router = Router();
  const controller = new AlunosController(services);

  router.use(authenticate(services.auth));
  router.get("/", authorize(Permissao.CONSULTAR_ALUNOS), asyncHandler(controller.list));
  router.get("/:id/historico-turmas", authorize(Permissao.CONSULTAR_ALUNOS), asyncHandler(controller.historicoTurmas));
  router.get("/:id", authorize(Permissao.CONSULTAR_ALUNOS), asyncHandler(controller.get));
  router.post("/", authorize(Permissao.GERENCIAR_ALUNOS), asyncHandler(controller.create));
  router.patch("/:id", authorize(Permissao.GERENCIAR_ALUNOS), asyncHandler(controller.update));
  router.delete("/:id", authorize(Permissao.GERENCIAR_ALUNOS), asyncHandler(controller.remove));
  router.post("/anonimizar-inativos", authorize(Permissao.GERENCIAR_ALUNOS), asyncHandler(controller.anonimizarInativos));
  router.post("/:id/consentimento", authorize(Permissao.GERENCIAR_ALUNOS), asyncHandler(controller.registrarConsentimento));
  router.delete("/:id/consentimento", authorize(Permissao.GERENCIAR_ALUNOS), asyncHandler(controller.revogarConsentimento));
  router.post("/:id/anonimizar", authorize(Permissao.GERENCIAR_ALUNOS), asyncHandler(controller.anonimizar));

  return router;
}
