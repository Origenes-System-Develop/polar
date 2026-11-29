import type { Request, Response } from "express";
import { z } from "zod";
import type { Services } from "../../shared/services.js";

const idParamSchema = z.object({ id: z.string().min(1) });
const filtroOcorrenciasSchema = z.object({
  turmaId: z.string().min(1).optional(),
  dataInicio: z.string().optional(),
  dataFim: z.string().optional(),
  bimestre: z.coerce.number().int().min(1).max(4).optional()
});

const exportacaoSchema = z.object({
  formato: z.enum(["csv", "xlsx", "pdf"]),
  filtros: filtroOcorrenciasSchema.default({})
});

export class RelatoriosController {
  constructor(private readonly services: Services) { }

  ocorrencias = async (req: Request, res: Response): Promise<Response> => {
    const entrada = filtroOcorrenciasSchema.parse(req.query);
    const filtro = {
      ...(entrada.turmaId ? { turmaId: entrada.turmaId } : {}),
      ...(entrada.dataInicio ? { dataInicio: entrada.dataInicio } : {}),
      ...(entrada.dataFim ? { dataFim: entrada.dataFim } : {}),
      ...(entrada.bimestre !== undefined ? { bimestre: entrada.bimestre } : {})
    };
    const resumo = await this.services.relatorios.ocorrenciasResumo(filtro);
    await this.services.auditoria.registrarLeitura({
      usuarioId: req.usuario!.id,
      acao: "RELATORIO_CONSULTADO",
      entidade: "relatorios",
      entidadeId: null,
      metadata: { ...filtro }
    });
    return res.json({ data: resumo });
  };

  // Os arquivos sao montados no navegador: a interface avisa antes de gerar.
  exportacao = async (req: Request, res: Response): Promise<Response> => {
    const { formato, filtros } = exportacaoSchema.parse(req.body);
    await this.services.auditoria.registrar({
      usuarioId: req.usuario!.id,
      acao: "RELATORIO_EXPORTADO",
      entidade: "relatorios",
      entidadeId: null,
      metadata: { formato, filtros }
    });
    return res.status(204).end();
  };

  aluno = async (req: Request, res: Response): Promise<Response> => {
    const params = idParamSchema.parse(req.params);
    const relatorio = await this.services.relatorios.aluno(params.id);
    await this.services.auditoria.registrarLeitura({
      usuarioId: req.usuario!.id,
      acao: "HISTORICO_ALUNO_CONSULTADO",
      entidade: "alunos",
      entidadeId: params.id
    });
    return res.json({ data: relatorio });
  };
}
