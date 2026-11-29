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
  EXPORTAR_COMPLETO = "exportar_completo",
  REGISTRAR_NOTAS = "registrar_notas",
  REGISTRAR_FALTAS = "registrar_faltas"
}

const permissoesPorPapel: Record<PapelUsuario, ReadonlySet<Permissao>> = {
  [PapelUsuario.PROFESSOR]: new Set([
    Permissao.REGISTRAR_OCORRENCIA,
    Permissao.CONSULTAR_OCORRENCIAS,
    Permissao.CONSULTAR_HISTORICO,
    Permissao.CONSULTAR_ALUNOS,
    Permissao.REGISTRAR_NOTAS,
    Permissao.REGISTRAR_FALTAS
  ]),
  [PapelUsuario.COORDENADOR]: new Set([
    Permissao.CONSULTAR_OCORRENCIAS,
    Permissao.CONSULTAR_HISTORICO,
    Permissao.CONSULTAR_ALUNOS,
    Permissao.ANALISAR_OCORRENCIA,
    Permissao.RESOLVER_OCORRENCIA,
    Permissao.CONSULTAR_RELATORIOS,
    Permissao.REGISTRAR_NOTAS,
    Permissao.REGISTRAR_FALTAS
  ]),
  [PapelUsuario.DIRETOR]: new Set([
    Permissao.CONSULTAR_OCORRENCIAS,
    Permissao.CONSULTAR_HISTORICO,
    Permissao.CONSULTAR_ALUNOS,
    Permissao.ENCERRAR_OCORRENCIA,
    Permissao.CONSULTAR_RELATORIOS,
    Permissao.EXPORTAR_COMPLETO,
    Permissao.GERENCIAR_LGPD,
    // Esqueceu a senha? A direcao gera uma provisoria (nao ha recuperacao por e-mail).
    Permissao.REDEFINIR_SENHA
  ]),
  [PapelUsuario.ADM]: new Set(Object.values(Permissao))
};

export function possuiPermissao(papel: PapelUsuario, permissao: Permissao): boolean {
  return permissoesPorPapel[papel].has(permissao);
}
