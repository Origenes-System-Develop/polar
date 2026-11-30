import type { DatabaseClient } from "../database.js";
import type { AuditLog } from "../../domain.js";

export interface FiltroAuditoria {
  usuarioId?: string | undefined;
  acao?: string | undefined;
  entidade?: string | undefined;
  // null procura registros sem entidade (relatorios, configuracoes).
  entidadeId?: string | null | undefined;
  // Instantes ISO, inclusivos.
  de?: string | undefined;
  ate?: string | undefined;
}

export interface AuditRepository {
  list(): Promise<AuditLog[]>;
  /** Pagina (a partir de 1) dos registros do filtro, do mais novo para o mais antigo, e o total. */
  consultar(filtro: FiltroAuditoria, limite: number, pagina: number): Promise<{ itens: AuditLog[]; total: number }>;
  existe(filtro: FiltroAuditoria): Promise<boolean>;
  create(log: AuditLog): Promise<AuditLog>;
}

function atende(log: AuditLog, filtro: FiltroAuditoria): boolean {
  const quando = new Date(log.criadoEm).getTime();
  return (
    (filtro.usuarioId === undefined || log.usuarioId === filtro.usuarioId) &&
    (filtro.acao === undefined || log.acao === filtro.acao) &&
    (filtro.entidade === undefined || log.entidade === filtro.entidade) &&
    (filtro.entidadeId === undefined || log.entidadeId === filtro.entidadeId) &&
    (filtro.de === undefined || quando >= new Date(filtro.de).getTime()) &&
    (filtro.ate === undefined || quando <= new Date(filtro.ate).getTime())
  );
}

export class JsonAuditRepository implements AuditRepository {
  constructor(private readonly db: DatabaseClient) {}

  async list(): Promise<AuditLog[]> {
    const state = await this.db.read();
    return state.auditLogs;
  }

  async consultar(filtro: FiltroAuditoria, limite: number, pagina: number): Promise<{ itens: AuditLog[]; total: number }> {
    const achados = (await this.list())
      .filter((log) => atende(log, filtro))
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.id.localeCompare(a.id));
    return { itens: achados.slice((pagina - 1) * limite, pagina * limite), total: achados.length };
  }

  async existe(filtro: FiltroAuditoria): Promise<boolean> {
    return (await this.list()).some((log) => atende(log, filtro));
  }

  async create(log: AuditLog): Promise<AuditLog> {
    return this.db.transaction((state) => {
      state.auditLogs.push(log);
      return log;
    });
  }
}
