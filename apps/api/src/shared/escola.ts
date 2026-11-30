import { PrioridadeOcorrencia } from "./domain.js";

// Chave do nome da escola na tabela de configuracoes.
export const NOME_ESCOLA = "nome_escola";

// Lido pelo login e pelo /me: o nome salvo pela administracao vale mais que NOME_ESCOLA do ambiente.
export async function nomeDaEscola(
  configuracoes: { get(chave: string): Promise<string | null> } | undefined,
  padrao: string | undefined
): Promise<string | null> {
  return ((await configuracoes?.get(NOME_ESCOLA)) ?? padrao) || null;
}

export interface CursosTecnicos {
  oferece: boolean;
  serieInicial: number;
  serieFinal: number;
  cursos: string[];
}

export const CURSOS_TECNICOS = "cursos_tecnicos";

export const SEM_CURSOS_TECNICOS: CursosTecnicos = { oferece: false, serieInicial: 1, serieFinal: 3, cursos: [] };

// Guardado como JSON na tabela de configuracoes; valor ilegivel volta ao padrao (a escola nao oferece).
export async function lerCursosTecnicos(configuracoes: { get(chave: string): Promise<string | null> }): Promise<CursosTecnicos> {
  const bruto = await configuracoes.get(CURSOS_TECNICOS);
  if (!bruto) return SEM_CURSOS_TECNICOS;
  try {
    return { ...SEM_CURSOS_TECNICOS, ...(JSON.parse(bruto) as Partial<CursosTecnicos>) };
  } catch {
    return SEM_CURSOS_TECNICOS;
  }
}

// Prazo de guarda da auditoria, em anos. Sem valor definido, nada e apagado.
export const PRAZO_AUDITORIA = "auditoria_anos";

export async function lerPrazoAuditoria(configuracoes: { get(chave: string): Promise<string | null> }): Promise<number | null> {
  const anos = Number(await configuracoes.get(PRAZO_AUDITORIA));
  return Number.isInteger(anos) && anos >= 1 ? anos : null;
}

// Aviso ao responsavel: a partir de qual prioridade sai o e-mail e se a categoria aparece nele
// e na pagina de ciencia.
export interface AvisoResponsavel {
  prioridadeMinima: PrioridadeOcorrencia;
  mostrarCategoria: boolean;
}

export const AVISO_RESPONSAVEL = "aviso_responsavel";

export const AVISO_PADRAO: AvisoResponsavel = { prioridadeMinima: PrioridadeOcorrencia.MEDIA, mostrarCategoria: false };

// O que a pagina de privacidade mostra e so a escola ou a Secretaria podem informar.
export interface DadosPrivacidade {
  controlador: string;
  encarregadoNome: string;
  encarregadoEmail: string;
  baseLegal: string;
  canalAtendimento: string;
  // Como falar com o controlador (o encarregado tem campo proprio).
  controladorContato: string;
}

export const PRIVACIDADE = "privacidade";

export const PRIVACIDADE_PADRAO: DadosPrivacidade = {
  controlador: "",
  encarregadoNome: "",
  encarregadoEmail: "",
  baseLegal: "",
  canalAtendimento: "",
  controladorContato: ""
};

// Registro do consentimento do responsavel: so vale se a base legal for o consentimento, por isso
// vem desligado.
export interface Consentimento {
  exigido: boolean;
  termo: string;
}

export const CONSENTIMENTO = "consentimento";

export const SEM_CONSENTIMENTO: Consentimento = { exigido: false, termo: "" };

// Valor guardado como JSON; ausente ou ilegivel volta ao padrao.
async function lerJson<T extends object>(
  configuracoes: { get(chave: string): Promise<string | null> },
  chave: string,
  padrao: T
): Promise<T> {
  const bruto = await configuracoes.get(chave);
  if (!bruto) return padrao;
  try {
    return { ...padrao, ...(JSON.parse(bruto) as Partial<T>) };
  } catch {
    return padrao;
  }
}

export const lerAvisoResponsavel = (configuracoes: { get(chave: string): Promise<string | null> }) =>
  lerJson(configuracoes, AVISO_RESPONSAVEL, AVISO_PADRAO);

export const lerConsentimento = (configuracoes: { get(chave: string): Promise<string | null> }) =>
  lerJson(configuracoes, CONSENTIMENTO, SEM_CONSENTIMENTO);

export const lerPrivacidade = (configuracoes: { get(chave: string): Promise<string | null> }) =>
  lerJson(configuracoes, PRIVACIDADE, PRIVACIDADE_PADRAO);

// Prazo de guarda dos dados de alunos desativados, em anos, aplicado pela tarefa mensal.
export const PRAZO_GUARDA = "alunos_guarda_anos";

export async function lerPrazoGuarda(configuracoes: { get(chave: string): Promise<string | null> }): Promise<number | null> {
  const anos = Number(await configuracoes.get(PRAZO_GUARDA));
  return Number.isInteger(anos) && anos >= 1 ? anos : null;
}
