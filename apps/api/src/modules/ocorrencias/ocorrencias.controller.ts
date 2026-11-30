import type { Request, Response } from "express";
import { z } from "zod";
import { badRequest } from "../../shared/errors/app-error.js";
import type { Services } from "../../shared/services.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { createOcorrenciaSchema, updateOcorrenciaSchema, updateStatusSchema, retificacaoSchema, resumoConvivaSchema } from "./ocorrencias.types.js";

const idParamSchema = z.object({ id: z.string().min(1) });
const alunoSchema = z.object({ alunoId: z.string().min(1).max(64).optional() });
const compartilhamentoSchema = alunoSchema.extend({ canal: z.enum(["copiar", "whatsapp"]) });

function requireActor(req: Request): AuthenticatedUser {
  const actor = req.usuario;
  if (!actor) {
    throw badRequest("Usuario autenticado nao encontrado.");
  }
  return actor;
}

export class OcorrenciasController {
  constructor(private readonly services: Services) { }

  list = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const bimestre = req.query.bimestre
      ? z.coerce.number().int().min(1).max(4).parse(req.query.bimestre)
      : undefined;

    const ocorrencias = await this.services.ocorrencias.list(actor, bimestre);
    return res.json({ data: await this.services.ocorrencias.marcarImpedimentos(ocorrencias, actor) });
  };

  get = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    const ocorrencia = await this.services.ocorrencias.get(params.id, actor);
    await this.services.auditoria.registrarLeitura({
      usuarioId: actor.id,
      acao: "OCORRENCIA_CONSULTADA",
      entidade: "ocorrencias",
      entidadeId: ocorrencia.id
    });
    const [marcada] = await this.services.ocorrencias.marcarImpedimentos([ocorrencia], actor);
    return res.json({ data: marcada });
  };

  // Chamada pela interface antes de copiar o link ou abrir o WhatsApp: o link sai da escola.
  compartilharCiencia = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    const { canal, alunoId } = compartilhamentoSchema.parse(req.body);
    // Mesmo escopo de quem pode ver a ocorrencia.
    const ocorrencia = await this.services.ocorrencias.get(params.id, actor);
    await this.services.auditoria.registrar({
      usuarioId: actor.id,
      acao: "CIENCIA_LINK_COMPARTILHADO",
      entidade: "ocorrencias",
      entidadeId: ocorrencia.id,
      metadata: { canal, alunoId: this.services.ocorrencias.envolvidoDa(ocorrencia, alunoId) }
    });
    return res.status(204).end();
  };

  retificar = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    const { texto } = retificacaoSchema.parse(req.body);
    return res.status(201).json({ data: await this.services.ocorrencias.retificar(params.id, texto, actor) });
  };

  resumoConviva = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    const { comRelato } = resumoConvivaSchema.parse(req.body ?? {});
    return res.json({ data: { texto: await this.services.ocorrencias.resumoParaConviva(params.id, comRelato, actor) } });
  };

  create = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const body = createOcorrenciaSchema.parse(req.body);
    const ocorrencia = await this.services.ocorrencias.create(body, actor);
    return res.status(201).json({ data: ocorrencia });
  };

  update = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    const body = updateOcorrenciaSchema.parse(req.body);
    const ocorrencia = await this.services.ocorrencias.update(params.id, body, actor);
    return res.json({ data: ocorrencia });
  };

  updateStatus = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    const body = updateStatusSchema.parse(req.body);
    const ocorrencia = await this.services.ocorrencias.updateStatus(params.id, body.status, actor, body.observacao);
    return res.json({ data: ocorrencia });
  };

  ciencia = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    return res.json({ data: await this.services.ocorrencias.ciencia(params.id, actor) });
  };

  renovarLinkCiencia = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    const { alunoId } = alunoSchema.parse(req.body ?? {});
    return res.json({ data: await this.services.ocorrencias.renovarLinkCiencia(params.id, actor, alunoId) });
  };

  historico = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    return res.json({ data: await this.services.ocorrencias.historico(params.id, actor) });
  };

  notificacoes = async (req: Request, res: Response): Promise<Response> => {
    const actor = requireActor(req);
    const params = idParamSchema.parse(req.params);
    return res.json({ data: await this.services.ocorrencias.notificacoesDaOcorrencia(params.id, actor) });
  };

  bloquearEdicaoHistorico = async (_req: Request, res: Response): Promise<Response> => {
    return res.status(405).json({
      error: {
        code: "HISTORICO_IMUTAVEL",
        message: "Historico de ocorrencia nao pode ser editado manualmente."
      }
    });
  };
}
