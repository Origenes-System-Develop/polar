import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { RecuperacaoSenhaRepository } from "../../shared/database/repositories/recuperacao-senha.repository.js";
import type { UserRepository } from "../../shared/database/repositories/user.repository.js";
import type { EnviarEmail } from "../../shared/email.js";
import { AppError } from "../../shared/errors/app-error.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";
import { semEmails } from "../../shared/utils/logs.js";

export const VALIDADE_RECUPERACAO_MS = 30 * 60 * 1000;

const resumo = (token: string): string => createHash("sha256").update(token).digest("hex");

const linkRecusado = () =>
  new AppError("Este link nao vale mais. Peca um novo na tela de entrada.", 400, "LINK_INVALIDO");

// "Esqueci minha senha" pela propria pessoa: ninguem da escola fica sabendo a senha de outra.
export class RecuperacaoService {
  constructor(
    private readonly users: UserRepository,
    private readonly pedidos: RecuperacaoSenhaRepository,
    private readonly audit: AuditRepository,
    private readonly enviarEmail: EnviarEmail | null,
    private readonly appUrl: string | undefined,
    // Todo pedido leva ao menos este tempo, exista ou nao o e-mail, para o relogio nao contar.
    private readonly esperaMinimaMs: number
  ) {}

  // Precisa de servidor de e-mail e do endereco publico do sistema.
  get disponivel(): boolean {
    return Boolean(this.enviarEmail && this.appUrl);
  }

  // Nunca diz se o e-mail existe: a resposta e a mesma em todos os casos.
  async solicitar(email: string): Promise<void> {
    await Promise.all([this.enviarLink(email), new Promise((pronto) => setTimeout(pronto, this.esperaMinimaMs))]);
  }

  async redefinir(token: string, novaSenha: string): Promise<void> {
    const pedido = await this.pedidos.consumir(resumo(token), new Date());
    const usuario = pedido && (await this.users.findById(pedido.usuarioId));
    if (!pedido || !usuario || !usuario.ativo || (usuario.versaoToken ?? 0) !== pedido.versaoToken) {
      throw linkRecusado();
    }
    const senhaHash = await bcrypt.hash(novaSenha, 10);
    const now = agoraIso();
    await this.users.update(usuario.id, (atual) => ({
      ...atual,
      senhaHash,
      precisaTrocarSenha: false,
      tentativasLoginInvalidas: 0,
      bloqueadoAte: null,
      versaoToken: (atual.versaoToken ?? 0) + 1,
      atualizadoEm: now
    }));
    await this.audit.create({
      id: novoId(),
      usuarioId: usuario.id,
      acao: "SENHA_RECUPERADA",
      entidade: "usuarios",
      entidadeId: usuario.id,
      metadata: {},
      criadoEm: now
    });
  }

  private async enviarLink(email: string): Promise<void> {
    if (!this.enviarEmail || !this.appUrl) return;
    const usuario = await this.users.findByEmail(email);
    if (!usuario || !usuario.ativo) return;

    const token = randomBytes(32).toString("base64url");
    await this.pedidos.guardar({
      tokenHash: resumo(token),
      usuarioId: usuario.id,
      versaoToken: usuario.versaoToken ?? 0,
      expiraEm: new Date(Date.now() + VALIDADE_RECUPERACAO_MS).toISOString()
    });
    // Depois do "#": o token nao vai para o servidor que entrega a pagina nem para os registros dele.
    const link = `${this.appUrl.replace(/\/$/, "")}/redefinir-senha#${token}`;
    try {
      await this.enviarEmail({
        para: usuario.email,
        assunto: "Nova senha no Polar",
        texto:
          `Olá, ${usuario.nome}.\n\nPara criar uma senha nova, abra este endereço em até 30 minutos:\n${link}\n\n` +
          "Se não foi você que pediu, ignore esta mensagem: a sua senha continua a mesma."
      });
    } catch (erro) {
      console.error("Falha ao enviar o e-mail de recuperacao:", semEmails(String(erro)));
    }
  }
}
