import type { AuthUser, UserRole } from "../auth/auth.types";

// Conta demonstracao (Expo): funciona inteira no navegador, com dados ficticios. Nada vai ao
// servidor nem ao banco real. E-mail e senha ficam a vista de proposito: nao abrem nada alem disto.
export const DEMO_EMAIL = "demo@polar.demo";
export const DEMO_SENHA = "demo";

export const CHAVE_DADOS = "polar_demo_dados";
export const CHAVE_GUIA = "polar_demo_guia";

export type PerfilDemo = "PROFESSOR" | "COORDENADOR" | "DIRETOR" | "ADM";

export const PERFIS_DEMO: Array<{ papel: PerfilDemo; rotulo: string }> = [
  { papel: "PROFESSOR", rotulo: "Professor" },
  { papel: "COORDENADOR", rotulo: "Coordenação" },
  { papel: "DIRETOR", rotulo: "Direção" },
  { papel: "ADM", rotulo: "Administração" }
];

const NOMES: Record<PerfilDemo, string> = {
  PROFESSOR: "Professor Demo",
  COORDENADOR: "Coordenação Demo",
  DIRETOR: "Direção Demo",
  ADM: "Administração Demo"
};

export const ESCOLA_DEMO = "Escola Demonstração";

export function idDemo(papel: PerfilDemo): string {
  return `demo-${papel.toLowerCase()}`;
}

export function usuarioDemo(papel: PerfilDemo, escola: string = ESCOLA_DEMO): AuthUser {
  return { id: idDemo(papel), nome: NOMES[papel], email: DEMO_EMAIL, papel, precisaTrocarSenha: false, avatar: null, escola };
}

export function ehDemo(user: { id: string } | null | undefined): boolean {
  return Boolean(user?.id.startsWith("demo-"));
}

export function ehPerfilDemo(papel: UserRole | undefined): papel is PerfilDemo {
  return PERFIS_DEMO.some((item) => item.papel === papel);
}

// Decide se um pedido da API deve ser respondido pela demonstracao. No login vale o e-mail
// informado (uma conta real nunca cai aqui); no resto, quem esta conectado.
export function pedidoDaDemonstracao(path: string, body: unknown, usuarioGuardado: string | null): boolean {
  try {
    if (path === "/auth/login") {
      const { email } = JSON.parse(String(body)) as { email?: string };
      return email?.trim().toLowerCase() === DEMO_EMAIL;
    }
    return ehDemo(usuarioGuardado ? (JSON.parse(usuarioGuardado) as { id: string }) : null);
  } catch {
    return false;
  }
}
