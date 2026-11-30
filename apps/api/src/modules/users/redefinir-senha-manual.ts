import bcrypt from "bcryptjs";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { UserRepository } from "../../shared/database/repositories/user.repository.js";
import { gerarSenhaTemporaria } from "../../shared/senha-temporaria.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";

// Recuperacao pelo servidor (scripts/redefinir-senha.ts), para quando nenhuma conta consegue
// redefinir pela tela. Reativa e destrava a conta, derruba as sessoes e obriga a troca.
export async function redefinirSenhaManual(
  repos: { users: UserRepository; audit: AuditRepository },
  email: string
): Promise<string> {
  const usuario = await repos.users.findByEmail(email);
  if (!usuario) {
    throw new Error("Nenhuma conta com este e-mail. Nada foi alterado.");
  }
  const senha = gerarSenhaTemporaria(usuario.papel);
  const senhaHash = await bcrypt.hash(senha, 10);
  const now = agoraIso();
  await repos.users.update(usuario.id, (atual) => ({
    ...atual,
    senhaHash,
    ativo: true,
    precisaTrocarSenha: true,
    tentativasLoginInvalidas: 0,
    bloqueadoAte: null,
    versaoToken: (atual.versaoToken ?? 0) + 1,
    atualizadoEm: now
  }));
  await repos.audit.create({
    id: novoId(),
    usuarioId: null,
    acao: "SENHA_REDEFINIDA_MANUAL",
    entidade: "usuarios",
    entidadeId: usuario.id,
    metadata: { ator: "sistema", origem: "script" },
    criadoEm: now
  });
  return senha;
}
