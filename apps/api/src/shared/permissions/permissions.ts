import { PapelUsuario } from "../domain.js";

export enum Permissao {
  REGISTRAR_OCORRENCIA = "registrar_ocorrencia",
  CONSULTAR_OCORRENCIAS = "consultar_ocorrencias",
  CONSULTAR_HISTORICO = "consultar_historico",
  CONSULTAR_ALUNOS = "consultar_alunos",
  ANALISAR_OCORRENCIA = "analisar_ocorrencia",
  RESOLVER_OCORRENCIA = "resolver_ocorrencia",
  ENCERRAR_OCORRENCIA = "encerrar_ocorrencia",
  GERENCIAR_USUARIOS = "gerenciar_usuarios",
  REDEFINIR_SENHA = "redefinir_senha",
  GERENCIAR_TURMAS = "gerenciar_turmas",
  GERENCIAR_ALUNOS = "gerenciar_alunos",
  GERENCIAR_CONFIGURACOES = "gerenciar_configuracoes",
  ACESSAR_AUDITORIA = "acessar_auditoria",
  CONSULTAR_RELATORIOS = "consultar_relatorios",
  // Pedidos de titulares, incidentes e exportacao dos dados de um aluno (direcao e ADM).
  GERENCIAR_LGPD = "gerenciar_lgpd",
  // Exportar tambem a descricao, o local e as testemunhas (direcao e ADM).
  EXPORTAR_COMPLETO = "exportar_completo"
}

// Quem presencia registra e acompanha o que registrou (professores e demais funcionarios).
const REGISTRO: readonly Permissao[] = [
  Permissao.REGISTRAR_OCORRENCIA,
  Permissao.CONSULTAR_OCORRENCIAS,
  Permissao.CONSULTAR_HISTORICO,
  Permissao.CONSULTAR_ALUNOS
];

const COORDENACAO = new Set([
  ...REGISTRO,
  Permissao.ANALISAR_OCORRENCIA,
  Permissao.RESOLVER_OCORRENCIA,
  Permissao.CONSULTAR_RELATORIOS
]);

const DIRECAO = new Set([
  ...REGISTRO,
  Permissao.ENCERRAR_OCORRENCIA,
  Permissao.CONSULTAR_RELATORIOS,
  Permissao.EXPORTAR_COMPLETO,
  Permissao.GERENCIAR_LGPD,
  // A direcao gera senha provisoria para quem nao consegue usar a recuperacao por e-mail.
  Permissao.REDEFINIR_SENHA
]);

const permissoesPorPapel: Record<PapelUsuario, ReadonlySet<Permissao>> = {
  [PapelUsuario.PROFESSOR]: new Set(REGISTRO),
  [PapelUsuario.FUNCIONARIO]: new Set(REGISTRO),
  [PapelUsuario.COORDENADOR]: COORDENACAO,
  [PapelUsuario.VICE_COORDENADOR]: COORDENACAO,
  [PapelUsuario.DIRETOR]: DIRECAO,
  [PapelUsuario.VICE_DIRETOR]: DIRECAO,
  [PapelUsuario.ADM]: new Set(Object.values(Permissao))
};

export function possuiPermissao(papel: PapelUsuario, permissao: Permissao): boolean {
  return permissoesPorPapel[papel].has(permissao);
}
