import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { AppConfig } from "../../shared/config.js";
import { PapelUsuario, usuarioPublico, type AvatarUsuario, type Usuario } from "../../shared/domain.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";
import { AppError, unauthorized } from "../../shared/errors/app-error.js";
import type { UserRepository } from "../../shared/database/repositories/user.repository.js";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { ConfiguracaoRepository } from "../../shared/database/repositories/configuracao.repository.js";
import { nomeDaEscola } from "../../shared/escola.js";
import type { EnviarEmail } from "../../shared/email.js";
import { semEmails } from "../../shared/utils/logs.js";
import type { AuthenticatedUser, LoginResult } from "./auth.types.js";

const MAX_TENTATIVAS_INVALIDAS = 5;
const LOCK_MINUTES = 15;

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly audit: AuditRepository,
    private readonly config: AppConfig,
    private readonly configuracoes?: ConfiguracaoRepository,
    private readonly enviarEmail: EnviarEmail | null = null
  ) {}

  get cookieSeguro(): boolean {
    return this.config.nodeEnv === "production";
  }

  // Confere a assinatura e o prazo e depois o banco: o papel e a situacao valem os de agora, e a
  // versao do token recusa as sessoes abertas antes da ultima revogacao.
  async validarSessao(token: string): Promise<AuthenticatedUser> {
    let payload: unknown;
    try {
      payload = jwt.verify(token, this.config.jwtSecret, { issuer: "pola-api" });
    } catch {
      throw unauthorized("Sessao invalida ou expirada.");
    }
    const { id, versao } = (payload ?? {}) as { id?: unknown; versao?: unknown };
    if (typeof id !== "string" || typeof versao !== "number") {
      throw unauthorized("Sessao invalida ou expirada.");
    }

    const usuario = await this.users.findById(id);
    if (!usuario || !usuario.ativo || (usuario.versaoToken ?? 0) !== versao) {
      throw unauthorized("Sessao encerrada. Entre de novo.");
    }
    return {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      papel: usuario.papel,
      precisaTrocarSenha: usuario.precisaTrocarSenha
    };
  }

  // Sair vale no servidor: sobe a versao e encerra todas as sessoes abertas da conta.
  async sair(usuarioId: string): Promise<void> {
    await this.users.update(usuarioId, (current) => ({
      ...current,
      versaoToken: (current.versaoToken ?? 0) + 1,
      atualizadoEm: agoraIso()
    }));
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao: "LOGOUT",
      entidade: "usuarios",
      entidadeId: usuarioId,
      metadata: {},
      criadoEm: agoraIso()
    });
  }

  // Guarda por e-mail especifico (nao por "banco vazio"): permite que o admin
  // real coexista com os dados de demonstracao do seed, em qualquer ordem de boot.
  async bootstrapAdminIfNeeded(): Promise<void> {
    // A checagem da senha vem antes da consulta ao banco de proposito: em serverless
    // este metodo roda a cada cold start, e sem BOOTSTRAP_ADMIN_PASSWORD definida ele
    // nao tem nada a fazer -- nao vale gastar uma ida ao banco por invocacao.
    const password = this.config.bootstrapAdminPassword;
    if (!password) {
      console.log("bootstrap ignorado: BOOTSTRAP_ADMIN_PASSWORD nao definida");
      return;
    }

    const existente = await this.users.findByEmail(this.config.bootstrapAdminEmail);
    if (existente) {
      console.log("bootstrap ignorado: o administrador ja existe");
      return;
    }

    if (password === "admin123" && this.config.nodeEnv === "production") {
      throw new Error("Senha bootstrap insegura em producao.");
    }

    const now = agoraIso();
    const usuario: Usuario = {
      id: novoId(),
      nome: "Administrador",
      email: this.config.bootstrapAdminEmail,
      papel: PapelUsuario.ADM,
      senhaHash: await bcrypt.hash(password, 10),
      ativo: true,
      precisaTrocarSenha: true,
      tentativasLoginInvalidas: 0,
      bloqueadoAte: null,
      versaoToken: 0,
      ultimoLoginEm: null,
      criadoEm: now,
      atualizadoEm: now
    };

    await this.users.create(usuario);
    await this.audit.create({
      id: novoId(),
      usuarioId: usuario.id,
      acao: "BOOTSTRAP_ADMIN_CRIADO",
      entidade: "usuarios",
      entidadeId: usuario.id,
      metadata: {},
      criadoEm: now
    });
    console.log("bootstrap: administrador criado com sucesso");
  }

  async login(email: string, password: string): Promise<LoginResult> {
    const usuario = await this.users.findByEmail(email);
    if (!usuario || !usuario.ativo) {
      throw unauthorized("E-mail ou senha invalidos.");
    }

    if (usuario.bloqueadoAte && new Date(usuario.bloqueadoAte).getTime() > Date.now()) {
      throw new AppError("Usuario bloqueado temporariamente por tentativas invalidas.", 423, "USER_LOCKED");
    }

    const passwordOk = await bcrypt.compare(password, usuario.senhaHash);
    if (!passwordOk) {
      await this.registerFailedLogin(usuario);
      throw unauthorized("E-mail ou senha invalidos.");
    }

    const now = agoraIso();
    const updated = await this.users.update(usuario.id, (current) => ({
      ...current,
      tentativasLoginInvalidas: 0,
      bloqueadoAte: null,
      ultimoLoginEm: now,
      atualizadoEm: now
    }));

    if (!updated) {
      throw unauthorized("E-mail ou senha invalidos.");
    }

    await this.audit.create({
      id: novoId(),
      usuarioId: updated.id,
      acao: "LOGIN_SUCESSO",
      entidade: "usuarios",
      entidadeId: updated.id,
      metadata: {},
      criadoEm: now
    });

    return this.emitirSessao(updated);
  }

  async atualizarAvatar(usuarioId: string, avatar: AvatarUsuario): Promise<LoginResult["user"]> {
    const now = agoraIso();
    const atualizado = await this.users.update(usuarioId, (current) => ({ ...current, avatar, atualizadoEm: now }));
    if (!atualizado) {
      throw unauthorized();
    }
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao: "AVATAR_ALTERADO",
      entidade: "usuarios",
      entidadeId: usuarioId,
      metadata: { tipo: avatar.tipo },
      criadoEm: now
    });
    return { ...usuarioPublico(atualizado), escola: await nomeDaEscola(this.configuracoes, this.config.schoolName) };
  }

  private async emitirSessao(usuario: Usuario): Promise<LoginResult> {
    const publicUser = usuarioPublico(usuario);
    const signOptions: SignOptions = {
      expiresIn: this.config.jwtExpiresIn as Exclude<SignOptions["expiresIn"], undefined>,
      issuer: "pola-api"
    };
    // So o necessario: o restante e lido do banco em validarSessao.
    const token = jwt.sign({ id: usuario.id, versao: usuario.versaoToken ?? 0 }, this.config.jwtSecret, signOptions);
    const { exp } = jwt.decode(token) as { exp: number };

    return {
      token,
      expiraEm: new Date(exp * 1000),
      user: { ...publicUser, escola: await nomeDaEscola(this.configuracoes, this.config.schoolName) }
    };
  }

  // Devolve a sessao nova: a troca encerra as sessoes anteriores, inclusive a que a pediu.
  async alterarSenha(usuarioId: string, senhaAtual: string, novaSenha: string): Promise<LoginResult> {
    const usuario = await this.users.findById(usuarioId);
    if (!usuario) {
      throw unauthorized();
    }

    const passwordOk = await bcrypt.compare(senhaAtual, usuario.senhaHash);
    if (!passwordOk) {
      throw unauthorized("Senha atual invalida.");
    }

    const novoHash = await bcrypt.hash(novaSenha, 10);
    const now = agoraIso();
    const atualizado = await this.users.update(usuario.id, (current) => ({
      ...current,
      senhaHash: novoHash,
      precisaTrocarSenha: false,
      versaoToken: (current.versaoToken ?? 0) + 1,
      atualizadoEm: now
    }));
    if (!atualizado) {
      throw unauthorized();
    }

    await this.audit.create({
      id: novoId(),
      usuarioId: usuario.id,
      acao: "SENHA_ALTERADA",
      entidade: "usuarios",
      entidadeId: usuario.id,
      metadata: {},
      criadoEm: now
    });

    return this.emitirSessao(atualizado);
  }

  private async registerFailedLogin(usuario: Usuario): Promise<void> {
    const attempts = usuario.tentativasLoginInvalidas + 1;
    const blockedUntil =
      attempts >= MAX_TENTATIVAS_INVALIDAS
        ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString()
        : usuario.bloqueadoAte;
    const now = agoraIso();

    await this.users.update(usuario.id, (current) => ({
      ...current,
      tentativasLoginInvalidas: attempts,
      bloqueadoAte: blockedUntil,
      atualizadoEm: now
    }));

    await this.audit.create({
      id: novoId(),
      usuarioId: usuario.id,
      acao: "LOGIN_FALHA",
      entidade: "usuarios",
      entidadeId: usuario.id,
      metadata: { tentativas: attempts },
      criadoEm: now
    });

    // So chega aqui quem nao estava bloqueado: cada bloqueio novo avisa uma vez.
    if (attempts >= MAX_TENTATIVAS_INVALIDAS && usuario.papel === PapelUsuario.ADM) {
      await this.avisarBloqueio(usuario);
    }
  }

  // O bloqueio pode ser provocado por outra pessoa: o administrador fica sabendo.
  private async avisarBloqueio(usuario: Usuario): Promise<void> {
    try {
      await this.enviarEmail?.({
        para: usuario.email,
        assunto: "Conta de administração bloqueada no Polar",
        texto:
          `A sua conta foi bloqueada por ${LOCK_MINUTES} minutos depois de várias senhas erradas.\n\n` +
          "Se não foi você, avise a direção. Outra conta de administração pode redefinir a senha em Usuários."
      });
    } catch (erro) {
      console.error("Falha ao avisar o bloqueio por e-mail:", semEmails(String(erro)));
    }
  }
}
