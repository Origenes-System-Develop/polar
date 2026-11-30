import type { AvatarUsuario, PapelUsuario } from "../../shared/domain.js";

export interface AuthenticatedUser {
  id: string;
  nome: string;
  email: string;
  papel: PapelUsuario;
  precisaTrocarSenha?: boolean;
}

export interface LoginResult {
  token: string;
  expiraEm: Date;
  user: {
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
    escola: string | null;
  };
}

declare global {
  namespace Express {
    interface Request {
      usuario?: AuthenticatedUser;
    }
  }
}
