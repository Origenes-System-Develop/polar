export enum PapelUsuario {
  PROFESSOR = "PROFESSOR",
  FUNCIONARIO = "FUNCIONARIO",
  COORDENADOR = "COORDENADOR",
  VICE_COORDENADOR = "VICE_COORDENADOR",
  DIRETOR = "DIRETOR",
  VICE_DIRETOR = "VICE_DIRETOR",
  ADM = "ADM"
}

// O vice tem as mesmas permissoes do titular e age no fluxo como ele.
export const PAPEIS_COORDENACAO: readonly PapelUsuario[] = [PapelUsuario.COORDENADOR, PapelUsuario.VICE_COORDENADOR];
export const PAPEIS_DIRECAO: readonly PapelUsuario[] = [PapelUsuario.DIRETOR, PapelUsuario.VICE_DIRETOR];

export enum StatusOcorrencia {
  REGISTRADA = "REGISTRADA",
  EM_ANALISE = "EM_ANALISE",
  RESOLVIDA = "RESOLVIDA",
  ENCERRADA = "ENCERRADA"
}

export enum PrioridadeOcorrencia {
  BAIXA = "BAIXA",
  MEDIA = "MEDIA",
  ALTA = "ALTA",
  URGENTE = "URGENTE"
}

// O que o aluno foi no fato (decisao da escola). Obrigatorio nas categorias marcadas.
export enum PapelAluno {
  NAO_INFORMADO = "NAO_INFORMADO",
  AUTOR = "AUTOR",
  VITIMA = "VITIMA",
  ENVOLVIDO = "ENVOLVIDO"
}

export interface Categoria {
  id: string;
  nome: string;
  ativa: boolean;
  exigePapelAluno: boolean;
}

// Categorias da lista inicial que ja comecam exigindo o papel do aluno.
export const CATEGORIAS_COM_PAPEL_OBRIGATORIO: readonly string[] = ["Discriminação (racismo, homofobia etc.)"];

// Nome que fica no cadastro depois de apagados os dados pessoais.
export const ALUNO_ANONIMIZADO = "Aluno anonimizado";

// Cada aluno de uma ocorrencia, com o papel no fato e a ciencia do responsavel dele. Com mais de um,
// o papel de todos e obrigatorio.
export interface EnvolvidoOcorrencia {
  alunoId: string;
  papel: PapelAluno;
  /** Quando o responsavel deste aluno confirmou que recebeu o aviso (link do e-mail/WhatsApp). */
  cienciaEm?: string | null;
}

// Lista inicial das categorias. A que vale e a do banco (tabela categorias_ocorrencia, populada
// com esta mesma lista pelo database/schema.sql); o banco em arquivo comeca por esta.
// Ocorrencias antigas mantem o texto livre que ja tinham.
export const CATEGORIAS_OCORRENCIA = [
  "Desrespeito",
  "Agressão verbal",
  "Agressão física",
  "Bullying ou intimidação",
  "Discriminação (racismo, homofobia etc.)",
  "Briga",
  "Atraso",
  "Saída sem autorização",
  "Ausência da sala de aula",
  "Não fez atividade",
  "Falta de material",
  "Uso indevido de celular",
  "Uniforme inadequado",
  "Indisciplina em sala",
  "Cola ou fraude em avaliação",
  "Dano ao patrimônio",
  "Furto",
  "Porte de objeto proibido",
  "Uso de cigarro, vape, álcool ou drogas",
  "Má conduta",
  "Outros"
] as const;

export enum TipoEnsino {
  REGULAR = "REGULAR",
  TECNICO = "TECNICO"
}

// Imagem de perfil: iniciais (padrao) ou avatar montado no estudio. `config` e o que o estudio
// precisa para reabrir a edicao; `svg` e o desenho pronto, exibido sempre dentro de <img>.
export type AvatarUsuario = { tipo: "iniciais" } | { tipo: "avatar"; config: Record<string, string>; svg: string };

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: PapelUsuario;
  senhaHash: string;
  ativo: boolean;
  precisaTrocarSenha: boolean;
  tentativasLoginInvalidas: number;
  bloqueadoAte: string | null;
  // Sobe quando as sessoes abertas devem cair (sair, desativar, senha ou papel novos).
  versaoToken: number;
  ultimoLoginEm: string | null;
  avatar?: AvatarUsuario | null;
  criadoEm: string;
  atualizadoEm: string;
}

export interface UsuarioPublico {
  id: string;
  nome: string;
  email: string;
  papel: PapelUsuario;
  ativo: boolean;
  precisaTrocarSenha: boolean;
  avatar: AvatarUsuario | null;
  criadoEm: string;
  atualizadoEm: string;
  ultimoLoginEm: string | null;
}

export interface Turma {
  id: string;
  nome: string;
  anoLetivo: number;
  turno: string;
  tipoEnsino: TipoEnsino;
  // So para ensino tecnico: curso da lista da escola e serie (dentro do intervalo que a escola define).
  curso?: string | null;
  serie?: number | null;
  ativa: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Aluno {
  id: string;
  nome: string;
  matricula: string;
  turmaId: string;
  responsavelNome: string;
  responsavelContato: string;
  responsavelEmail: string;
  ativo: boolean;
  // Consentimento do responsavel, quando a escola liga o registro (LGPD, art. 14, par. 1o).
  consentimentoEm?: string | null;
  consentimentoPorId?: string | null;
  consentimentoTermo?: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

export interface AlunoTurmaHistorico {
  id: string;
  alunoId: string;
  turmaId: string;
  anoLetivo: number;
  criadoEm: string;
}

export interface Ocorrencia {
  id: string;
  /** O primeiro de `envolvidos`: mantido na coluna aluno_id. */
  alunoId: string;
  /** Pelo menos um, sem limite, na ordem em que foram informados. */
  envolvidos: EnvolvidoOcorrencia[];
  categoria: string;
  prioridade: PrioridadeOcorrencia;
  bimestre: number;
  descricao: string;
  local?: string;
  testemunhas?: string;
  status: StatusOcorrencia;
  criadoPorId: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface OcorrenciaHistorico {
  id: string;
  ocorrenciaId: string;
  status: StatusOcorrencia;
  acao: string;
  observacao: string | null;
  usuarioId: string;
  criadoEm: string;
}

export interface AuditLog {
  id: string;
  usuarioId: string | null;
  acao: string;
  entidade: string;
  entidadeId: string | null;
  metadata: Record<string, unknown>;
  criadoEm: string;
}

export type DestinatarioNotificacao = "PAET" | "COORDENACAO" | "DIRECAO" | "RESPONSAVEL";
// NAO_ENVIADO: e-mail desligado (sem SMTP) ou destinatario sem e-mail cadastrado.
export type ResultadoNotificacao = "ENVIADO" | "FALHOU" | "NAO_ENVIADO";

export interface NotificacaoOcorrencia {
  id: string;
  ocorrenciaId: string;
  destinatario: DestinatarioNotificacao;
  resultado: ResultadoNotificacao;
  /** Nos avisos ao responsavel, de qual aluno. */
  alunoId?: string | null;
  criadoEm: string;
}

export interface DatabaseState {
  usuarios: Usuario[];
  turmas: Turma[];
  alunos: Aluno[];
  alunosTurmasHistorico: AlunoTurmaHistorico[];
  ocorrencias: Ocorrencia[];
  ocorrenciaHistorico: OcorrenciaHistorico[];
  notificacoesOcorrencia: NotificacaoOcorrencia[];
  auditLogs: AuditLog[];
  // Ajustes da escola em chave/valor (hoje so "nome_escola").
  configuracoes: Record<string, string>;
  // Janelas do limite de login, pela chave (resumo SHA-256).
  tentativasLogin: Record<string, { contagem: number; expiraEm: string }>;
  categorias: Categoria[];
  // Links de ciencia gerados de novo, por "<ocorrencia>:<aluno>".
  linksCiencia: Record<string, { nonce: string; geradoEm: string | null }>;
  recuperacoesSenha: Array<{ tokenHash: string; usuarioId: string; versaoToken: number; expiraEm: string }>;
  solicitacoes: SolicitacaoTitular[];
  incidentes: Incidente[];
}

export function usuarioPublico(usuario: Usuario): UsuarioPublico {
  return {
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papel: usuario.papel,
    ativo: usuario.ativo,
    precisaTrocarSenha: usuario.precisaTrocarSenha,
    avatar: usuario.avatar ?? null,
    criadoEm: usuario.criadoEm,
    atualizadoEm: usuario.atualizadoEm,
    ultimoLoginEm: usuario.ultimoLoginEm
  };
}

// Direitos do titular (LGPD, art. 18).
export const TIPOS_SOLICITACAO = [
  "CONFIRMACAO",
  "ACESSO",
  "CORRECAO",
  "ANONIMIZACAO_BLOQUEIO_ELIMINACAO",
  "PORTABILIDADE",
  "ELIMINACAO_CONSENTIMENTO",
  "INFORMACAO_COMPARTILHAMENTO",
  "INFORMACAO_CONSENTIMENTO",
  "REVOGACAO_CONSENTIMENTO"
] as const;

export type SituacaoSolicitacao = "ABERTA" | "ATENDIDA" | "NEGADA";

export interface SolicitacaoTitular {
  id: string;
  tipo: (typeof TIPOS_SOLICITACAO)[number];
  alunoId: string | null;
  solicitante: string;
  vinculo: string;
  // Pedido feito na pagina publica: como responder, o aluno citado e o que a pessoa escreveu. A
  // equipe confirma a identidade e liga o pedido ao cadastro.
  contato: string;
  alunoInformado: string;
  detalhes: string;
  // Dias civis (AAAA-MM-DD).
  recebidaEm: string;
  prazoEm: string;
  situacao: SituacaoSolicitacao;
  resposta: string;
  responsavelId: string | null;
  concluidaEm: string | null;
  // null = enviado pela pagina publica.
  criadoPorId: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

// Os seis itens da comunicacao de incidente (art. 48, par. 1o) e quando foi feita.
export interface Incidente {
  id: string;
  conhecidoEm: string;
  naturezaDados: string;
  titulares: string;
  medidasSeguranca: string;
  riscos: string;
  motivoDemora: string;
  medidasMitigacao: string;
  comunicadoAnpdEm: string | null;
  comunicadoTitularesEm: string | null;
  comunicadoPor: string;
  criadoPorId: string;
  criadoEm: string;
  atualizadoEm: string;
}
