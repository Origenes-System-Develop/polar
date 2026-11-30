import { Router } from "express";
import { Permissao } from "../../shared/permissions/permissions.js";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate, authorize } from "../../shared/middlewares/auth.middleware.js";
import type { Services } from "../../shared/services.js";
import { UsersController } from "./users.controller.js";

export function usersRoutes(services: Services): Router {
  const router = Router();
  const controller = new UsersController(services);

  router.use(authenticate(services.auth));
  router.get("/", authorize(Permissao.GERENCIAR_USUARIOS, Permissao.REDEFINIR_SENHA), asyncHandler(controller.list));
  router.post("/", authorize(Permissao.GERENCIAR_USUARIOS), asyncHandler(controller.create));
  router.post("/encerrar-sessoes", authorize(Permissao.GERENCIAR_USUARIOS), asyncHandler(controller.encerrarSessoes));
  router.patch("/:id", authorize(Permissao.GERENCIAR_USUARIOS), asyncHandler(controller.update));
  router.post("/:id/redefinir-senha", authorize(Permissao.REDEFINIR_SENHA), asyncHandler(controller.redefinirSenha));

  return router;
}
