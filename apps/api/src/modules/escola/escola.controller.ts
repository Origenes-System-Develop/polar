import type { Request, Response } from "express";
import { z } from "zod";
import { PrioridadeOcorrencia } from "../../shared/domain.js";
import type { Services } from "../../shared/services.js";

export const renomearEscolaSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome da escola.").max(120, "O nome pode ter no maximo 120 caracteres.")
});

export const cursosTecnicosSchema = z
  .object({
    oferece: z.boolean(),
    serieInicial: z.coerce.number().int().min(1).max(9),
    serieFinal: z.coerce.number().int().min(1).max(9),
    cursos: z.array(z.string().trim().min(2).max(80)).max(20)
  })
  .refine((v) => v.serieFinal >= v.serieInicial, { message: "A serie final nao pode ser menor que a inicial." })
  .refine((v) => !v.oferece || v.cursos.length > 0, { message: "Informe pelo menos um curso tecnico." })
  // Sem repetir curso (ignorando caixa); vale a primeira grafia.
  .transform((v) => ({ ...v, cursos: v.cursos.filter((c, i) => v.cursos.findIndex((o) => o.toLowerCase() === c.toLowerCase()) === i) }));

export const prazoAuditoriaSchema = z.object({
  anos: z.number().int().min(1, "O prazo minimo e de 1 ano.").max(50).nullable()
});

export const avisoResponsavelSchema = z.object({
  prioridadeMinima: z.nativeEnum(PrioridadeOcorrencia),
  mostrarCategoria: z.boolean()
});

const textoCurto = (max: number) => z.string().trim().max(max);

export const privacidadeSchema = z.object({
  controlador: textoCurto(200),
  encarregadoNome: textoCurto(120),
  encarregadoEmail: z.union([z.literal(""), textoCurto(160).email("E-mail do encarregado invalido.")]),
  baseLegal: textoCurto(500),
  canalAtendimento: textoCurto(300),
  controladorContato: textoCurto(200).default("")
});

export const consentimentoSchema = z
  .object({ exigido: z.boolean(), termo: textoCurto(1000) })
  .refine((v) => !v.exigido || v.termo.length >= 20, { message: "Escreva o texto do termo (pelo menos 20 caracteres).", path: ["termo"] });

export class EscolaController {
  constructor(private readonly services: Services) {}

  dados = async (_req: Request, res: Response): Promise<Response> => {
    return res.json({ data: await this.services.escola.dados() });
  };

  definirCursosTecnicos = async (req: Request, res: Response): Promise<Response> => {
    const valor = cursosTecnicosSchema.parse(req.body);
    return res.json({ data: await this.services.escola.definirCursosTecnicos(valor, req.usuario?.id ?? "sistema") });
  };

  definirPrazoAuditoria = async (req: Request, res: Response): Promise<Response> => {
    const { anos } = prazoAuditoriaSchema.parse(req.body);
    return res.json({ data: { anos: await this.services.escola.definirPrazoAuditoria(anos, req.usuario!.id) } });
  };

  definirPrazoGuarda = async (req: Request, res: Response): Promise<Response> => {
    const { anos } = prazoAuditoriaSchema.parse(req.body);
    return res.json({ data: { anos: await this.services.escola.definirPrazoGuarda(anos, req.usuario!.id) } });
  };

  definirAvisoResponsavel = async (req: Request, res: Response): Promise<Response> => {
    const valor = avisoResponsavelSchema.parse(req.body);
    return res.json({ data: await this.services.escola.definirAvisoResponsavel(valor, req.usuario!.id) });
  };

  definirPrivacidade = async (req: Request, res: Response): Promise<Response> => {
    const valor = privacidadeSchema.parse(req.body);
    return res.json({ data: await this.services.escola.definirPrivacidade(valor, req.usuario!.id) });
  };

  definirConsentimento = async (req: Request, res: Response): Promise<Response> => {
    const valor = consentimentoSchema.parse(req.body);
    return res.json({ data: await this.services.escola.definirConsentimento(valor, req.usuario!.id) });
  };

  renomear = async (req: Request, res: Response): Promise<Response> => {
    const { nome } = renomearEscolaSchema.parse(req.body);
    return res.json({ data: { nome: await this.services.escola.renomear(nome, req.usuario?.id ?? "sistema") } });
  };
}
