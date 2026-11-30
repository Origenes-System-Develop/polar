export type PapelUsuario = "PROFESSOR" | "FUNCIONARIO" | "COORDENADOR" | "VICE_COORDENADOR" | "DIRETOR" | "VICE_DIRETOR" | "ADM";

export type StatusOcorrencia = "REGISTRADA" | "EM_ANALISE" | "RESOLVIDA" | "ENCERRADA";

export type PrioridadeOcorrencia = "BAIXA" | "MEDIA" | "ALTA" | "URGENTE";

export const STATUS_LABEL: Record<StatusOcorrencia, string> = {
  REGISTRADA: "Registrada",
  EM_ANALISE: "Em análise",
  RESOLVIDA: "Resolvida",
  ENCERRADA: "Encerrada"
};

// O historico e append-only: o texto gravado nao muda. Acento e nome do status entram so na tela.
export function acaoLegivel(acao: string): string {
  return acao
    .replace(/^Ocorrencia /, "Ocorrência ")
    .replace(/^Retificacao do registro$/, "Retificação do registro")
    .replace(/\b(REGISTRADA|EM_ANALISE|RESOLVIDA|ENCERRADA)\b/g, (status) => STATUS_LABEL[status as StatusOcorrencia].toLowerCase());
}

export type PapelAluno = "NAO_INFORMADO" | "AUTOR" | "VITIMA" | "ENVOLVIDO";

export const PAPEL_ALUNO_LABEL: Record<PapelAluno, string> = {
  NAO_INFORMADO: "Não informado",
  AUTOR: "Autor",
  VITIMA: "Vítima",
  ENVOLVIDO: "Envolvido"
};

export const PRIORIDADES_OCORRENCIA = [
  { value: "BAIXA", label: "Baixa", peso: 1 },
  { value: "MEDIA", label: "Média", peso: 2 },
  { value: "ALTA", label: "Alta", peso: 3 },
  { value: "URGENTE", label: "Urgente", peso: 4 }
] as const satisfies ReadonlyArray<{ value: PrioridadeOcorrencia; label: string; peso: number }>;

export const PRIORIDADE_LABEL: Record<PrioridadeOcorrencia, string> = Object.fromEntries(
  PRIORIDADES_OCORRENCIA.map(({ value, label }) => [value, label])
) as Record<PrioridadeOcorrencia, string>;

export const PRIORIDADE_PESO: Record<PrioridadeOcorrencia, number> = Object.fromEntries(
  PRIORIDADES_OCORRENCIA.map(({ value, peso }) => [value, peso])
) as Record<PrioridadeOcorrencia, number>;

export interface ApiData<T> {
  data: T;
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: PapelUsuario;
  ativo: boolean;
  precisaTrocarSenha?: boolean;
  ultimoLoginEm?: string | null;
}

export interface Turma {
  id: string;
  nome: string;
  anoLetivo: number;
  turno: string;
  tipoEnsino: "REGULAR" | "TECNICO";
  curso?: string | null;
  serie?: number | null;
  ativa: boolean;
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface Aluno {
  id: string;
  nome: string;
  matricula: string;
  turmaId: string;
  responsavelNome?: string;
  responsavelContato?: string;
  responsavelEmail?: string;
  ativo: boolean;
  consentimentoEm?: string | null;
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface AlunoTurmaHistorico {
  id: string;
  alunoId: string;
  turmaId: string;
  anoLetivo: number;
  criadoEm: string;
}

export interface AlunoDetalhado extends Aluno {
  turma: string;
}

export interface AlunoComResumoOcorrencias extends Aluno {
  totalOcorrencias: number;
  temOcorrenciaGrave: boolean;
}

export interface AlunoDetalhadoComResumoOcorrencias extends AlunoDetalhado, AlunoComResumoOcorrencias {}

export interface EnvolvidoOcorrencia {
  alunoId: string;
  papel: PapelAluno;
  cienciaEm?: string | null;
}

export interface Ocorrencia {
  id: string;
  // O primeiro de `envolvidos`.
  alunoId: string;
  envolvidos: EnvolvidoOcorrencia[];
  categoria: string;
  prioridade: PrioridadeOcorrencia;
  bimestre: number;
  descricao: string;
  local?: string;
  testemunhas?: string;
  status: StatusOcorrencia;
  criadoPorId: string;
  // A API marca quando quem esta vendo registrou e outra pessoa precisa tratar.
  autorImpedido?: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface OcorrenciaDetalhada extends Ocorrencia {
  // Resumo para listas: "Nome" ou "Nome e mais 3"; as turmas envolvidas.
  aluno: string;
  turma: string;
  alunos: Array<EnvolvidoOcorrencia & { nome: string; turma: string }>;
}

export interface OcorrenciaHistorico {
  id: string;
  ocorrenciaId: string;
  status: StatusOcorrencia;
  acao: string;
  observacao: string | null;
  usuarioId: string;
  usuarioNome: string;
  criadoEm: string;
}

export interface NotificacaoOcorrencia {
  id: string;
  ocorrenciaId: string;
  destinatario: "PAET" | "COORDENACAO" | "DIRECAO" | "RESPONSAVEL";
  // Nos avisos ao responsavel, de qual aluno.
  alunoId?: string | null;
  resultado: "ENVIADO" | "FALHOU" | "NAO_ENVIADO";
  criadoEm: string;
}

export interface DashboardResumo {
  totalOcorrencias: number;
  ocorrenciasPorStatus: Partial<Record<StatusOcorrencia, number>>;
  ocorrenciasPorPrioridade: Partial<Record<PrioridadeOcorrencia, number>>;
  ocorrenciasPorCategoria: Record<string, number>;
  // Registradas por quem esta vendo e que outra pessoa precisa tratar.
  ocorrenciasImpedidasPorStatus?: Partial<Record<StatusOcorrencia, number>>;
}

export interface MovimentacaoRecente {
  id: string;
  ocorrenciaId: string;
  acao: string;
  status: StatusOcorrencia;
  usuarioNome: string;
  criadoEm: string;
}

export interface RelatorioOcorrencias {
  total: number;
  byStatus: Partial<Record<StatusOcorrencia, number>>;
  byPriority: Partial<Record<PrioridadeOcorrencia, number>>;
  byCategory: Record<string, number>;
  byPapel?: Partial<Record<PapelAluno, number>>;
  byTurma: { nome: string; total: number }[];
  byPeriodo: { periodo: string; total: number }[];
  ocorrencias: LinhaRelatorio[];
}

export interface CreateOcorrenciaPayload {
  envolvidos: Array<{ alunoId: string; papel: PapelAluno }>;
  categoria: string;
  prioridade: PrioridadeOcorrencia;
  bimestre: number;
  descricao: string;
  local?: string;
  testemunhas?: string;
  confirmarModeracao?: boolean;
}

// Campos que o autor pode alterar enquanto a ocorrencia esta REGISTRADA.
export type UpdateOcorrenciaPayload = Partial<
  Pick<CreateOcorrenciaPayload, "categoria" | "prioridade" | "descricao" | "local" | "testemunhas" | "envolvidos" | "confirmarModeracao">
>;

export interface CreateAlunoPayload {
  nome: string;
  matricula: string;
  turmaId: string;
  responsavelNome?: string;
  responsavelContato?: string;
  responsavelEmail?: string;
}

export interface UpdateAlunoPayload {
  nome?: string;
  matricula?: string;
  turmaId?: string;
  responsavelNome?: string;
  responsavelContato?: string;
  responsavelEmail?: string;
  ativo?: boolean;
}

export interface CreateTurmaPayload {
  nome: string;
  anoLetivo: number;
  turno: string;
  tipoEnsino?: "REGULAR" | "TECNICO";
  curso?: string | null;
  serie?: number | null;
}

export interface UpdateTurmaPayload {
  nome?: string;
  anoLetivo?: number;
  turno?: string;
  tipoEnsino?: "REGULAR" | "TECNICO";
  curso?: string | null;
  serie?: number | null;
  ativa?: boolean;
}

export interface CursosTecnicos {
  oferece: boolean;
  serieInicial: number;
  serieFinal: number;
  cursos: string[];
}

export interface DadosEscola {
  nome: string | null;
  cursosTecnicos: CursosTecnicos;
  prazoAuditoriaAnos?: number | null;
  prazoGuardaAnos?: number | null;
  avisoResponsavel?: AvisoResponsavel;
  privacidade?: DadosPrivacidade;
  consentimento?: Consentimento;
}

// Registro do consentimento do responsavel (desligado de inicio).
export interface Consentimento {
  exigido: boolean;
  termo: string;
}

export interface RelatorioOcorrenciasFiltro {
  turmaId?: string;
  dataInicio?: string;
  dataFim?: string;
  bimestre?: number;
}

export interface CreateUsuarioPayload {
  nome: string;
  email: string;
  papel: PapelUsuario;
}

export interface UpdateUsuarioPayload {
  nome?: string;
  email?: string;
  papel?: PapelUsuario;
  ativo?: boolean;
}


export interface IndicadorAluno {
  cor: "verde" | "amarelo" | "vermelho";
  texto: string;
}

export function calcularIndicadorAluno(
  totalOcorrencias: number,
  temOcorrenciaGrave: boolean
): IndicadorAluno {
  if (totalOcorrencias === 0) {
    return { cor: "verde", texto: "Sem ocorrências" };
  }
  if (temOcorrenciaGrave || totalOcorrencias >= 4) {
    return { cor: "vermelho", texto: "Atenção" };
  }
  return { cor: "amarelo", texto: "Poucas ocorrências" };
}

export interface AvisoResponsavel {
  prioridadeMinima: PrioridadeOcorrencia;
  mostrarCategoria: boolean;
}

export interface DadosPrivacidade {
  controlador: string;
  encarregadoNome: string;
  encarregadoEmail: string;
  baseLegal: string;
  canalAtendimento: string;
  controladorContato: string;
}

export interface Categoria {
  id: string;
  nome: string;
  ativa: boolean;
  exigePapelAluno: boolean;
}

// Linha do relatorio, uma por aluno de cada ocorrencia: o texto livre so vem na exportacao completa.
export type LinhaRelatorio = Omit<OcorrenciaDetalhada, "descricao" | "local" | "testemunhas" | "alunos"> &
  Partial<Pick<OcorrenciaDetalhada, "descricao" | "local" | "testemunhas">> & { papelAluno?: PapelAluno };

// O que a pagina de privacidade mostra a qualquer visitante.
export interface DadosPublicosEscola {
  nome: string | null;
  privacidade?: DadosPrivacidade;
  mostrarCategoriaNoAviso?: boolean;
  prazoGuardaAnos?: number | null;
  prazoAuditoriaAnos?: number | null;
  recuperacaoPorEmail?: boolean;
}
