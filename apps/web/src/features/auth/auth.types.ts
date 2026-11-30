import type { AvatarUsuario } from "../avatar/tipos";

export type UserRole = "PROFESSOR" | "FUNCIONARIO" | "COORDENADOR" | "VICE_COORDENADOR" | "DIRETOR" | "VICE_DIRETOR" | "ADM";

export interface AuthUser {
  id: string;
  nome: string;
  email: string;
  papel: UserRole;
  precisaTrocarSenha?: boolean;
  avatar?: AvatarUsuario | null;
  escola?: string | null;
}

export interface LoginResponse {
  user: AuthUser;
}
