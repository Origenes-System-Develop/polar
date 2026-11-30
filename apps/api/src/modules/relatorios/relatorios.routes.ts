import { Router } from "express";
import { Permissao } from "../../shared/permissions/permissions.js";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate, authorize } from "../../shared/middlewares/auth.middleware.js";
import type { Services } from "../../shared/services.js";
import { RelatoriosController } from "./relatorios.controller.js";

export function relatoriosRoutes(services: Services): Router {
  const router = Router();
  const controller = new RelatoriosController(services);

  router.use(authenticate(services.auth));
  router.get("/ocorrencias", authorize(Permissao.CONSULTAR_RELATORIOS), asyncHandler(controller.ocorrencias));
  router.get("/alunos/:id", authorize(Permissao.CONSULTAR_RELATORIOS), asyncHandler(controller.aluno));
  router.post("/exportacoes", authorize(Permissao.CONSULTAR_RELATORIOS), asyncHandler(controller.exportacao));

  return router;
}
