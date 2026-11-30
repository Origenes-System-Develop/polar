import { z } from "zod";
import { TIPOS_SOLICITACAO } from "../../shared/domain.js";

const dia = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a data no formato AAAA-MM-DD.")
  .refine((valor) => !Number.isNaN(Date.parse(`${valor}T00:00:00Z`)), "Data invalida.");
const texto = (max: number) => z.string().trim().max(max);
const obrigatorio = (max: number, nome: string) => texto(max).min(3, `Informe ${nome}.`);

export const criarSolicitacaoSchema = z.object({
  tipo: z.enum(TIPOS_SOLICITACAO),
  alunoId: z.string().min(1).max(64).nullable().default(null),
  solicitante: obrigatorio(120, "quem pediu"),
  vinculo: texto(60).default(""),
  recebidaEm: dia
});

export const atualizarSolicitacaoSchema = z.object({
  situacao: z.enum(["ABERTA", "ATENDIDA", "NEGADA"]),
  resposta: texto(2000).default("")
});

export const filtroSolicitacoesSchema = z.object({
  situacao: z.enum(["ABERTA", "ATENDIDA", "NEGADA"]).optional(),
  // So as abertas que vencem em ate 3 dias (ou ja venceram).
  vencendo: z.enum(["1"]).optional()
});

// Os seis itens da comunicacao (LGPD, art. 48, par. 1o) e as datas.
export const incidenteSchema = z.object({
  conhecidoEm: dia,
  naturezaDados: obrigatorio(2000, "a natureza dos dados afetados"),
  titulares: obrigatorio(2000, "os titulares envolvidos"),
  medidasSeguranca: texto(2000).default(""),
  riscos: texto(2000).default(""),
  motivoDemora: texto(2000).default(""),
  medidasMitigacao: texto(2000).default(""),
  comunicadoAnpdEm: dia.nullable().default(null),
  comunicadoTitularesEm: dia.nullable().default(null),
  comunicadoPor: texto(120).default("")
});

export type NovaSolicitacao = z.infer<typeof criarSolicitacaoSchema>;
export type DadosIncidente = z.infer<typeof incidenteSchema>;
