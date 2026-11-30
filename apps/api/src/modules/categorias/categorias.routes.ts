import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { z } from "zod";
import { Permissao } from "../../shared/permissions/permissions.js";
import { asyncHandler } from "../../shared/middlewares/async-handler.js";
import { authenticate, authorize } from "../../shared/middlewares/auth.middleware.js";
import { opcoesLimitePorUsuario } from "../../shared/middlewares/limite-por-usuario.js";
import type { Services } from "../../shared/services.js";

export const criarCategoriaSchema = z.object({
  nome: z.string().trim().min(3, "Informe um nome com pelo menos 3 caracteres.").max(120)
});
// Um ajuste por pedido: situacao ou exigencia do papel do aluno.
const ajusteSchema = z.union([z.object({ ativa: z.boolean() }).strict(), z.object({ exigePapelAluno: z.boolean() }).strict()]);
const idSchema = z.object({ id: z.string().min(1).max(64) });

// A lista ativa serve aos formularios e filtros de todos; mudar a lista e das configuracoes.
export function categoriasRoutes(services: Services): Router {
  const router = Router();
  const gerenciar = authorize(Permissao.GERENCIAR_CONFIGURACOES);

  router.use(rateLimit({ ...opcoesLimitePorUsuario(1000), keyGenerator: (req) => ipKeyGenerator(req.ip ?? "desconhecido") }));
  router.use(authenticate(services.auth));
  router.get(
    "/",
    rateLimit(opcoesLimitePorUsuario(300)),
    asyncHandler(async (_req, res) => res.json({ data: await services.categorias.listAtivas() }))
  );
  router.get(
    "/todas",
    gerenciar,
    rateLimit(opcoesLimitePorUsuario(300)),
    asyncHandler(async (_req, res) => res.json({ data: await services.categorias.listTodas() }))
  );
  router.post(
    "/",
    gerenciar,
    rateLimit(opcoesLimitePorUsuario(30)),
    asyncHandler(async (req, res) => {
      const { nome } = criarCategoriaSchema.parse(req.body);
      res.status(201).json({ data: await services.categorias.criar(nome, req.usuario!.id) });
    })
  );
  router.patch(
    "/:id",
    gerenciar,
    rateLimit(opcoesLimitePorUsuario(60)),
    asyncHandler(async (req, res) => {
      const { id } = idSchema.parse(req.params);
      const ajuste = ajusteSchema.parse(req.body);
      const categoria =
        "ativa" in ajuste
          ? await services.categorias.definirAtiva(id, ajuste.ativa, req.usuario!.id)
          : await services.categorias.definirExigePapel(id, ajuste.exigePapelAluno, req.usuario!.id);
      res.json({ data: categoria });
    })
  );

  return router;
}
