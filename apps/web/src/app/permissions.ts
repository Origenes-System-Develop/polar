import type { UserRole } from "../features/auth/auth.types";

export type Permission =
  | "dashboard:view"
  | "ocorrencias:view"
  | "ocorrencias:create"
  | "ocorrencias:status:analise"
  | "ocorrencias:status:resolver"
  | "ocorrencias:status:encerrar"
  | "ocorrencias:status:devolver"
  | "ocorrencias:retificar"
  | "ocorrencias:conviva"
  | "alunos:view"
  | "alunos:manage"
  | "turmas:view"
  | "turmas:manage"
  | "usuarios:manage"
  | "usuarios:senha"
  | "relatorios:view"
  | "relatorios:exportar-completo"
  | "configuracoes:manage"
  | "auditoria:view"
  | "lgpd:view";

const REGISTRO: Permission[] = ["dashboard:view", "ocorrencias:view", "ocorrencias:create", "alunos:view"];

const COORDENACAO: Permission[] = [
  "dashboard:view",
  "ocorrencias:view",
  "ocorrencias:create",
  "ocorrencias:status:analise",
  "ocorrencias:status:resolver",
  "ocorrencias:retificar",
  "ocorrencias:conviva",
  "alunos:view",
  "turmas:view",
  "relatorios:view"
];

const DIRECAO: Permission[] = [
  "dashboard:view",
  "ocorrencias:view",
  "ocorrencias:create",
  "ocorrencias:status:encerrar",
  "ocorrencias:status:devolver",
  "ocorrencias:retificar",
  "ocorrencias:conviva",
  // A ficha do aluno e onde a direcao exporta os dados dele (a API ja permitia a consulta).
  "alunos:view",
  "usuarios:senha",
  "relatorios:view",
  "relatorios:exportar-completo",
  "lgpd:view"
];

const rolePermissions: Record<UserRole, Permission[]> = {
  PROFESSOR: REGISTRO,
  FUNCIONARIO: REGISTRO,
  COORDENADOR: COORDENACAO,
  VICE_COORDENADOR: COORDENACAO,
  DIRETOR: DIRECAO,
  VICE_DIRETOR: DIRECAO,
  ADM: [
    "dashboard:view",
    "ocorrencias:view",
    "ocorrencias:create",
    "ocorrencias:conviva",
    "alunos:view",
    "alunos:manage",
    "turmas:view",
    "turmas:manage",
    "usuarios:manage",
    "usuarios:senha",
    "relatorios:view",
    "relatorios:exportar-completo",
    "configuracoes:manage",
    "auditoria:view",
    "lgpd:view"
  ]
};

export function canAccess(userRole: UserRole | undefined, permission: Permission): boolean {
  if (!userRole) return false;
  return rolePermissions[userRole].includes(permission);
}
