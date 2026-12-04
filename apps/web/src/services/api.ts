import { pedidoDaDemonstracao } from "../features/demo/sessao";

// A API vive sob /api em qualquer ambiente, na mesma origem da interface: em producao a Vercel
// serve o build estatico e encaminha /api/* para a funcao; em desenvolvimento o Vite faz o mesmo
// pelo proxy (vite.config.ts).
const API_URL = (import.meta.env.VITE_API_URL ?? "/api").replace(/\/$/, "");
export const USER_KEY = "polar_user";
const LOGIN_PATH = "/auth/login";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code = "API_ERROR",
    public readonly details: unknown = null
  ) {
    super(message);
  }
}

// O token fica em cookie httpOnly, que o script nao le. Versoes antigas o guardavam aqui.
localStorage.removeItem("polar_token");

// No navegador so o usuario guardado: sem ele o app volta para o login.
export function clearSession(): void {
  localStorage.removeItem(USER_KEY);
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  // Conta demonstracao: respondida no proprio navegador, sem tocar no servidor.
  if (pedidoDaDemonstracao(path, options.body, localStorage.getItem(USER_KEY))) {
    const { responderDemo } = await import("../features/demo/api");
    return (await responderDemo(path, options)) as T;
  }

  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    // Manda o cookie de sessao tambem quando VITE_API_URL aponta para outra porta.
    credentials: "include"
  });

  // 401 no login e credencial recusada, nao sessao expirada: segue para o erro
  // comum abaixo, com a mensagem da API ("E-mail ou senha invalidos.").
  if (response.status === 401 && path !== LOGIN_PATH) {
    clearSession();
    if (window.location.pathname !== "/login") {
      window.location.assign("/login");
    }
    throw new ApiError("Sua sessão expirou. Entre de novo.", 401, "UNAUTHORIZED");
  }

  if (response.status === 403) {
    const corpo = await response.clone().json().catch(() => null);
    if (corpo?.error?.code === "TROCA_SENHA_OBRIGATORIA") {
      if (window.location.pathname !== "/perfil") window.location.assign("/perfil");
      throw new ApiError(corpo.error.message, 403, "TROCA_SENHA_OBRIGATORIA");
    }
    if (window.location.pathname !== "/acesso-negado") {
      window.location.assign("/acesso-negado");
    }
    throw new ApiError("Seu perfil não tem permissão para isso.", 403, "FORBIDDEN");
  }

  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const message = body?.error?.message ?? body?.message ?? "Não foi possível concluir. Tente de novo.";
    const code = body?.error?.code ?? "API_ERROR";
    throw new ApiError(message, response.status, code, body?.error?.details ?? null);
  }

  return body as T;
}
