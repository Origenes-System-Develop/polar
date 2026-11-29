// Trava do reset de contas (item 8 do relatorio do TCC). O reset apaga ocorrencias,
// historico, notas, faltas, auditoria e usuarios. Um .env apontando para a producao
// destruiria tudo sem perguntar. Fica separado do script para ser testado sem banco.

export const FLAG_CONFIRMACAO = "--confirmo-apagar-tudo";

const HOSTS_LOCAIS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export type DecisaoReset =
  | { permitido: true; exigeConfirmacao: boolean; nomeBanco: string }
  | { permitido: false; motivo: string };

export function avaliarReset(opcoes: { nodeEnv: string | undefined; databaseUrl: string; argv: readonly string[] }): DecisaoReset {
  let url: URL;
  try {
    url = new URL(opcoes.databaseUrl);
  } catch {
    return { permitido: false, motivo: "DATABASE_URL invalida." };
  }
  const nomeBanco = decodeURIComponent(url.pathname.replace(/^\//, ""));

  const riscos: string[] = [];
  if (opcoes.nodeEnv === "production") {
    riscos.push("NODE_ENV=production");
  }
  if (!HOSTS_LOCAIS.has(url.hostname)) {
    riscos.push(`banco fora desta maquina (${url.hostname})`);
  }

  if (riscos.length === 0) {
    return { permitido: true, exigeConfirmacao: false, nomeBanco };
  }
  if (!opcoes.argv.includes(FLAG_CONFIRMACAO)) {
    return {
      permitido: false,
      motivo:
        `Reset recusado: ${riscos.join(" e ")}. Nada foi apagado. ` +
        `Para apagar mesmo assim, rode de novo com ${FLAG_CONFIRMACAO} e digite o nome do banco quando pedido.`
    };
  }
  return { permitido: true, exigeConfirmacao: true, nomeBanco };
}

export function confirmacaoValida(digitado: string, nomeBanco: string): boolean {
  return nomeBanco.length > 0 && digitado.trim() === nomeBanco;
}
