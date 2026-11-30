import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { z } from "zod";
import { Permissao } from "../../shared/permissions/permissions.js";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate, authorize } from "../../shared/middlewares/auth.middleware.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import type { Services } from "../../shared/services.js";
import { atualizarSolicitacaoSchema, criarSolicitacaoSchema, filtroSolicitacoesSchema, incidenteSchema } from "./lgpd.types.js";

const idSchema = z.object({ id: z.string().min(1).max(64) });

// Pedidos de titulares e incidentes: so a direcao e a administracao.
export function lgpdRoutes(services: Services): Router {
  const router = Router();
  const permitido = authorize(Permissao.GERENCIAR_LGPD);
  const limite = rateLimit(opcoesLimitePorUsuario(120));

  router.use(rateLimit({ ...opcoesLimitePorUsuario(1000), keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido") }));
  router.use(authenticate(services.auth));

  router.get(
    "/solicitacoes",
    permitido,
    limite,
    asyncHandler(async (req, res) =>
      res.json({ data: await services.lgpd.listarSolicitacoes(filtroSolicitacoesSchema.parse(req.query)) })
    )
  );
  router.post(
    "/solicitacoes",
    permitido,
    limite,
    asyncHandler(async (req, res) =>
      res.status(201).json({ data: await services.lgpd.registrarSolicitacao(criarSolicitacaoSchema.parse(req.body), req.usuario!.id) })
    )
  );
  router.patch(
    "/solicitacoes/:id",
    permitido,
    limite,
    asyncHandler(async (req, res) => {
      const { id } = idSchema.parse(req.params);
      res.json({ data: await services.lgpd.atualizarSolicitacao(id, atualizarSolicitacaoSchema.parse(req.body), req.usuario!.id) });
    })
  );
  router.get(
    "/incidentes",
    permitido,
    limite,
    asyncHandler(async (_req, res) => res.json({ data: await services.lgpd.listarIncidentes() }))
  );
  router.post(
    "/incidentes",
    permitido,
    limite,
    asyncHandler(async (req, res) =>
      res.status(201).json({ data: await services.lgpd.registrarIncidente(incidenteSchema.parse(req.body), req.usuario!.id) })
    )
  );
  router.put(
    "/incidentes/:id",
    permitido,
    limite,
    asyncHandler(async (req, res) => {
      const { id } = idSchema.parse(req.params);
      res.json({ data: await services.lgpd.atualizarIncidente(id, incidenteSchema.parse(req.body), req.usuario!.id) });
    })
  );
  router.get(
    "/alunos/:id/exportacao",
    permitido,
    rateLimit(opcoesLimitePorUsuario(30)),
    asyncHandler(async (req, res) => {
      const { id } = idSchema.parse(req.params);
      res.json({ data: await services.lgpd.exportarAluno(id, req.usuario!.id) });
    })
  );

  return router;
}
