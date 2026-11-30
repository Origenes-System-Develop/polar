import type { AuditLog } from "../../shared/domain.js";
import type { AuditRepository, FiltroAuditoria } from "../../shared/database/repositories/audit.repository.js";
import type { UserRepository } from "../../shared/database/repositories/user.repository.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";

// Uma consulta repetida da mesma pessoa ao mesmo registro so e anotada de novo depois disto.
const INTERVALO_LEITURA_MS = 60 * 60 * 1000;

export interface RegistroDeAuditoria {
  usuarioId: string;
  acao: string;
  entidade: string;
  entidadeId: string | null;
  metadata?: Record<string, unknown>;
}

export interface PaginaDeAuditoria {
  data: Array<AuditLog & { usuarioNome: string | null }>;
  total: number;
  pagina: number;
  limite: number;
}

export class AuditoriaService {
  constructor(
    private readonly audit: AuditRepository,
    private readonly users: UserRepository
  ) {}

  async consultar(filtro: FiltroAuditoria, limite: number, pagina: number): Promise<PaginaDeAuditoria> {
    const [{ itens, total }, usuarios] = await Promise.all([this.audit.consultar(filtro, limite, pagina), this.users.list()]);
    const nomes = new Map(usuarios.map((usuario) => [usuario.id, usuario.nome]));
    return {
      data: itens.map((log) => ({ ...log, usuarioNome: (log.usuarioId && nomes.get(log.usuarioId)) || null })),
      total,
      pagina,
      limite
    };
  }

  async registrar({ metadata = {}, ...registro }: RegistroDeAuditoria): Promise<void> {
    await this.audit.create({ id: novoId(), ...registro, metadata, criadoEm: agoraIso() });
  }

  // Leitura de dado pessoal: uma anotacao por pessoa, registro e hora, para saber quem consultou
  // sem encher a tabela a cada recarga da tela.
  async registrarLeitura(registro: RegistroDeAuditoria): Promise<void> {
    const { usuarioId, acao, entidade, entidadeId } = registro;
    const de = new Date(Date.now() - INTERVALO_LEITURA_MS).toISOString();
    if (await this.audit.existe({ usuarioId, acao, entidade, entidadeId, de })) return;
    await this.registrar(registro);
  }
}
