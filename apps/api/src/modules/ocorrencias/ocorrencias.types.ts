import { z } from "zod";
import { PapelAluno, PrioridadeOcorrencia, StatusOcorrencia } from "../../shared/domain.js";

function normalizePrioridade(value: unknown): unknown {
  if (value === undefined || value === null) {
    return value;
  }
  const raw = String(value).trim().toUpperCase();
  const aliases: Record<string, PrioridadeOcorrencia> = {
    BAIXA: PrioridadeOcorrencia.BAIXA,
    MEDIA: PrioridadeOcorrencia.MEDIA,
    MÉDIA: PrioridadeOcorrencia.MEDIA,
    ALTA: PrioridadeOcorrencia.ALTA,
    URGENTE: PrioridadeOcorrencia.URGENTE,
    "URGÊNCIA": PrioridadeOcorrencia.URGENTE
  };
  return aliases[raw] ?? raw;
}

// Caracteres de controle invisiveis nao sao texto valido; acentuacao PT-BR e SEMPRE valida.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function semCaracteresDeControle(value: string): boolean {
  return !CONTROL_CHARS.test(value);
}

function removerHtml(value: string): string {
  return value.replace(/<[^>]*>/g, "").trim();
}

// Aqui so a forma: quem confere se esta na lista do banco e o servico.
const categoria = z.string().trim().min(1, "Escolha uma categoria da lista.").max(120);

function textoLimpo(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .refine(semCaracteresDeControle, { message: "Texto contem caracteres de controle invalidos." })
    .transform(removerHtml);
}

// Sem limite de alunos por ocorrencia.
const envolvidos = z
  .array(
    z.object({
      alunoId: z.string().trim().min(1, "Aluno e obrigatorio."),
      papel: z.nativeEnum(PapelAluno).default(PapelAluno.NAO_INFORMADO)
    })
  )
  .min(1, "Aluno e obrigatorio.");

const camposDoRegistro = z.object({
  // Atalho para um aluno so; com `envolvidos`, e ele que vale.
  alunoId: z.string().trim().min(1, "Aluno e obrigatorio.").optional(),
  envolvidos: envolvidos.optional(),
  categoria,
  prioridade: z.preprocess(normalizePrioridade, z.nativeEnum(PrioridadeOcorrencia)),
  descricao: textoLimpo(2000).pipe(z.string().min(10, "Descricao deve ter pelo menos 10 caracteres.")),
  local: textoLimpo(160).optional(),
  testemunhas: textoLimpo(240).optional(),
  papelAluno: z.nativeEnum(PapelAluno).optional(),
  bimestre: z.coerce.number().int().min(1).max(4),
  confirmarModeracao: z.boolean().optional()
});

export const createOcorrenciaSchema = camposDoRegistro.superRefine((dados, contexto) => {
  if (!dados.alunoId && !dados.envolvidos) {
    contexto.addIssue({ code: z.ZodIssueCode.custom, path: ["alunoId"], message: "Aluno e obrigatorio." });
  }
});

export const updateOcorrenciaSchema = z.object({
  categoria: categoria.optional(),
  prioridade: z.preprocess(normalizePrioridade, z.nativeEnum(PrioridadeOcorrencia)).optional(),
  descricao: textoLimpo(2000).pipe(z.string().min(10)).optional(),
  local: textoLimpo(160).optional(),
  testemunhas: textoLimpo(240).optional(),
  papelAluno: z.nativeEnum(PapelAluno).optional(),
  // A lista completa, ja com quem entra e quem sai.
  envolvidos: envolvidos.optional(),
  confirmarModeracao: z.boolean().optional()
});

export const retificacaoSchema = z.object({
  texto: textoLimpo(500).pipe(z.string().min(10, "Escreva a retificacao com pelo menos 10 caracteres."))
});

export const resumoConvivaSchema = z.object({ comRelato: z.boolean().default(false) });

export const updateStatusSchema = z.object({
  status: z.nativeEnum(StatusOcorrencia),
  observacao: textoLimpo(500).optional()
});
