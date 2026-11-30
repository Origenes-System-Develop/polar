import type { Request, Response } from "express";
import { z } from "zod";
import { forbidden } from "../../shared/errors/app-error.js";
import { Permissao, possuiPermissao } from "../../shared/permissions/permissions.js";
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
  filtros: filtroOcorrenciasSchema.default({}),
  completa: z.boolean().default(false)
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
    const resumo = await this.services.relatorios.resumoSemTextoLivre(filtro);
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
    const { formato, filtros, completa } = exportacaoSchema.parse(req.body);
    if (completa && !possuiPermissao(req.usuario!.papel, Permissao.EXPORTAR_COMPLETO)) {
      throw forbidden("A exportacao completa e restrita a direcao e a administracao.");
    }
    await this.services.auditoria.registrar({
      usuarioId: req.usuario!.id,
      acao: "RELATORIO_EXPORTADO",
      entidade: "relatorios",
      entidadeId: null,
      metadata: { formato, filtros, completa }
    });
    if (!completa) return res.status(204).end();
    // As linhas com o texto livre so saem daqui, depois de anotadas.
    const periodo = {
      ...(filtros.turmaId ? { turmaId: filtros.turmaId } : {}),
      ...(filtros.dataInicio ? { dataInicio: filtros.dataInicio } : {}),
      ...(filtros.dataFim ? { dataFim: filtros.dataFim } : {}),
      ...(filtros.bimestre !== undefined ? { bimestre: filtros.bimestre } : {})
    };
    return res.json({ data: (await this.services.relatorios.ocorrenciasResumo(periodo)).ocorrencias });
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
