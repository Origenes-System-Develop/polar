import { Router } from "express";
import { Permissao } from "../../shared/permissions/permissions.js";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate, authorize } from "../../shared/middlewares/auth.middleware.js";
import type { Services } from "../../shared/services.js";
import { OcorrenciasController } from "./ocorrencias.controller.js";

export function ocorrenciasRoutes(services: Services): Router {
  const router = Router();
  const controller = new OcorrenciasController(services);

  router.use(authenticate(services.auth));
  router.get("/", authorize(Permissao.CONSULTAR_OCORRENCIAS), asyncHandler(controller.list));
  router.get("/:id", authorize(Permissao.CONSULTAR_OCORRENCIAS), asyncHandler(controller.get));
  router.post("/", authorize(Permissao.REGISTRAR_OCORRENCIA), asyncHandler(controller.create));
  router.patch("/:id", authorize(Permissao.REGISTRAR_OCORRENCIA), asyncHandler(controller.update));
  router.put("/:id", authorize(Permissao.REGISTRAR_OCORRENCIA), asyncHandler(controller.update));
  router.patch("/:id/status", authorize(Permissao.CONSULTAR_OCORRENCIAS), asyncHandler(controller.updateStatus));
  router.get("/:id/ciencia", authorize(Permissao.CONSULTAR_OCORRENCIAS), asyncHandler(controller.ciencia));
  router.post("/:id/ciencia/novo-link", authorize(Permissao.CONSULTAR_OCORRENCIAS), asyncHandler(controller.renovarLinkCiencia));
  router.post("/:id/ciencia/compartilhamento", authorize(Permissao.CONSULTAR_OCORRENCIAS), asyncHandler(controller.compartilharCiencia));
  router.post("/:id/retificacoes", authorize(Permissao.CONSULTAR_OCORRENCIAS), asyncHandler(controller.retificar));
  router.post("/:id/resumo-conviva", authorize(Permissao.CONSULTAR_OCORRENCIAS), asyncHandler(controller.resumoConviva));
  router.get("/:id/historico",authorize(Permissao.CONSULTAR_HISTORICO), asyncHandler(controller.historico));
  router.get("/:id/notificacoes", authorize(Permissao.CONSULTAR_HISTORICO), asyncHandler(controller.notificacoes));
  router.put("/:id/historico/:historicoId", asyncHandler(controller.bloquearEdicaoHistorico));
  router.patch("/:id/historico/:historicoId", asyncHandler(controller.bloquearEdicaoHistorico));

  return router;
}
