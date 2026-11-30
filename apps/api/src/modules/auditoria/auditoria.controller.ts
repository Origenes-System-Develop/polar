import type { Request, Response } from "express";
import { z } from "zod";
import type { Services } from "../../shared/services.js";

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a data no formato AAAA-MM-DD.");

export const consultaAuditoriaSchema = z.object({
  usuarioId: z.string().min(1).max(64).optional(),
  acao: z.string().min(1).max(80).optional(),
  entidade: z.string().min(1).max(80).optional(),
  entidadeId: z.string().min(1).max(64).optional(),
  de: dia.optional(),
  ate: dia.optional(),
  limite: z.coerce.number().int().min(1).max(200).default(50),
  pagina: z.coerce.number().int().min(1).default(1)
});

export class AuditoriaController {
  constructor(private readonly services: Services) {}

  list = async (req: Request, res: Response): Promise<Response> => {
    const { limite, pagina, de, ate, ...filtro } = consultaAuditoriaSchema.parse(req.query);
    // As datas sao dias de Brasilia (UTC-3, sem horario de verao).
    const periodo = {
      de: de ? new Date(`${de}T00:00:00.000-03:00`).toISOString() : undefined,
      ate: ate ? new Date(`${ate}T23:59:59.999-03:00`).toISOString() : undefined
    };
    return res.json(await this.services.auditoria.consultar({ ...filtro, ...periodo }, limite, pagina));
  };
}
