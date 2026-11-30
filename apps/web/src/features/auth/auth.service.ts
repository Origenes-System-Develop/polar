import { apiRequest, USER_KEY } from "../../services/api";
import type { AvatarUsuario } from "../avatar/tipos";
import type { AuthUser, LoginResponse } from "./auth.types";

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function storeUser(user: AuthUser): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearUser(): void {
  localStorage.removeItem(USER_KEY);
}

export async function loginRequest(email: string, senha: string): Promise<LoginResponse> {
  const result = await apiRequest<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, senha })
  });
  storeUser(result.user);
  return result;
}

// Encerra a sessao no servidor, que tambem apaga o cookie.
export async function sairRequest(): Promise<void> {
  await apiRequest("/auth/sair", { method: "POST" });
}

// A API grava um cookie de sessao novo: a troca encerra as sessoes anteriores.
export async function alterarSenhaRequest(senhaAtual: string, novaSenha: string): Promise<LoginResponse> {
  const result = await apiRequest<LoginResponse>("/auth/alterar-senha", {
    method: "POST",
    body: JSON.stringify({ senhaAtual, novaSenha })
  });
  storeUser(result.user);
  return result;
}

// Salva a imagem de perfil e guarda o usuario atualizado (com o avatar) no navegador.
export async function salvarAvatarRequest(avatar: AvatarUsuario): Promise<AuthUser> {
  const { user } = await apiRequest<{ user: AuthUser }>("/auth/avatar", { method: "PATCH", body: JSON.stringify(avatar) });
  storeUser(user);
  return user;
}

// Troca o nome da escola (so a administracao) e atualiza o usuario guardado no navegador.
export async function renomearEscolaRequest(nome: string): Promise<string> {
  const { data } = await apiRequest<{ data: { nome: string } }>("/escola", { method: "PUT", body: JSON.stringify({ nome }) });
  return data.nome;
}
