import type { Request, Response } from "express";
import { z } from "zod";
import type { Services } from "../../shared/services.js";
import { createAlunoSchema, updateAlunoSchema } from "./alunos.types.js";

const idParamSchema = z.object({ id: z.string().min(1) });

export class AlunosController {
  constructor(private readonly services: Services) {}

  list = async (_req: Request, res: Response): Promise<Response> => {
    return res.json({ data: await this.services.alunos.list() });
  };

  get = async (req: Request, res: Response): Promise<Response> => {
    const params = idParamSchema.parse(req.params);
    const aluno = await this.services.alunos.get(params.id);
    // A ficha do aluno traz os dados do responsavel e abre o historico dele na interface.
    await this.services.auditoria.registrarLeitura({
      usuarioId: req.usuario!.id,
      acao: "HISTORICO_ALUNO_CONSULTADO",
      entidade: "alunos",
      entidadeId: aluno.id
    });
    return res.json({ data: aluno });
  };

  historicoTurmas = async (req: Request, res: Response): Promise<Response> => {
    const params = idParamSchema.parse(req.params);

    return res.json({
      data: await this.services.alunos.historicoTurmas(params.id)
    });
  };

  create = async (req: Request, res: Response): Promise<Response> => {
    const body = createAlunoSchema.parse(req.body);
    const aluno = await this.services.alunos.create(body, req.usuario?.id ?? "sistema");
    return res.status(201).json({ data: aluno });
  };

  update = async (req: Request, res: Response): Promise<Response> => {
    const params = idParamSchema.parse(req.params);
    const body = updateAlunoSchema.parse(req.body);
    const aluno = await this.services.alunos.update(params.id, body, req.usuario?.id ?? "sistema");
    return res.json({ data: aluno });
  };

  anonimizar = async (req: Request, res: Response): Promise<Response> => {
    const params = idParamSchema.parse(req.params);
    return res.json({ data: await this.services.alunos.anonimizar(params.id, req.usuario?.id ?? "sistema") });
  };

  anonimizarInativos = async (req: Request, res: Response): Promise<Response> => {
    const { anos } = z.object({ anos: z.coerce.number().int().min(1).max(50) }).parse(req.body);
    return res.json({ data: { anonimizados: await this.services.alunos.anonimizarInativos(anos, req.usuario?.id ?? "sistema") } });
  };

  remove = async (req: Request, res: Response): Promise<Response> => {
    const params = idParamSchema.parse(req.params);
    const aluno = await this.services.alunos.remove(params.id, req.usuario?.id ?? "sistema");
    return res.json({ data: aluno });
  };

  registrarConsentimento = async (req: Request, res: Response): Promise<Response> => {
    const { id } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    return res.json({ data: await this.services.alunos.definirConsentimento(id, true, req.usuario!.id) });
  };

  revogarConsentimento = async (req: Request, res: Response): Promise<Response> => {
    const { id } = z.object({ id: z.string().min(1).max(64) }).parse(req.params);
    return res.json({ data: await this.services.alunos.definirConsentimento(id, false, req.usuario!.id) });
  };
}
