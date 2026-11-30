import type { Pool, QueryResultRow } from "pg";
import type { Incidente, SolicitacaoTitular } from "../../domain.js";
import type { LgpdRepository, RegistroLgpdRepository } from "../repositories/lgpd.repository.js";
import { dateOnlyFromDb, dbDateTime, isoFromDbRequired } from "./postgres-client.js";

type Tipo = "texto" | "dia" | "instante";

// Cada campo do dominio, a coluna e como converter. A coluna id e sempre a primeira.
type Mapa<T> = Array<[keyof T & string, string, Tipo]>;

class PostgresRegistros<T extends { id: string }> implements RegistroLgpdRepository<T> {
  constructor(
    private readonly pool: Pool,
    private readonly tabela: string,
    private readonly mapa: Mapa<T>,
    private readonly ordem: string
  ) {}

  async list(): Promise<T[]> {
    const { rows } = await this.pool.query(`${this.selecionar()} ORDER BY ${this.ordem}`);
    return rows.map((row) => this.ler(row));
  }

  async findById(id: string): Promise<T | null> {
    const { rows } = await this.pool.query(`${this.selecionar()} WHERE id = $1`, [id]);
    return rows[0] ? this.ler(rows[0]) : null;
  }

  async create(registro: T): Promise<T> {
    const colunas = this.mapa.map(([, coluna]) => coluna);
    await this.pool.query(
      `INSERT INTO ${this.tabela} (${colunas.join(", ")}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(", ")})`,
      this.valores(registro)
    );
    return registro;
  }

  async update(registro: T): Promise<T> {
    const campos = this.mapa.slice(1).map(([, coluna], i) => `${coluna} = $${i + 2}`);
    await this.pool.query(`UPDATE ${this.tabela} SET ${campos.join(", ")} WHERE id = $1`, this.valores(registro));
    return registro;
  }

  private selecionar(): string {
    return `SELECT ${this.mapa.map(([, coluna]) => coluna).join(", ")} FROM ${this.tabela}`;
  }

  private valores(registro: T): unknown[] {
    return this.mapa.map(([campo, , tipo]) => {
      const valor = registro[campo];
      return tipo === "instante" && typeof valor === "string" ? dbDateTime(valor) : valor;
    });
  }

  private ler(row: QueryResultRow): T {
    return Object.fromEntries(
      this.mapa.map(([campo, coluna, tipo]) => {
        const valor = row[coluna] as unknown;
        if (valor === null) return [campo, null];
        if (tipo === "dia") return [campo, dateOnlyFromDb(valor as string)];
        if (tipo === "instante") return [campo, isoFromDbRequired(valor as Date)];
        return [campo, typeof valor === "string" && coluna.endsWith("id") ? valor.trim() : valor];
      })
    ) as T;
  }
}

const SOLICITACOES: Mapa<SolicitacaoTitular> = [
  ["id", "id", "texto"],
  ["tipo", "tipo", "texto"],
  ["alunoId", "aluno_id", "texto"],
  ["solicitante", "solicitante", "texto"],
  ["vinculo", "vinculo", "texto"],
  ["contato", "contato", "texto"],
  ["alunoInformado", "aluno_informado", "texto"],
  ["detalhes", "detalhes", "texto"],
  ["recebidaEm", "recebida_em", "dia"],
  ["prazoEm", "prazo_em", "dia"],
  ["situacao", "situacao", "texto"],
  ["resposta", "resposta", "texto"],
  ["responsavelId", "responsavel_id", "texto"],
  ["concluidaEm", "concluida_em", "instante"],
  ["criadoPorId", "criado_por_id", "texto"],
  ["criadoEm", "criado_em", "instante"],
  ["atualizadoEm", "atualizado_em", "instante"]
];

const INCIDENTES: Mapa<Incidente> = [
  ["id", "id", "texto"],
  ["conhecidoEm", "conhecido_em", "dia"],
  ["naturezaDados", "natureza_dados", "texto"],
  ["titulares", "titulares", "texto"],
  ["medidasSeguranca", "medidas_seguranca", "texto"],
  ["riscos", "riscos", "texto"],
  ["motivoDemora", "motivo_demora", "texto"],
  ["medidasMitigacao", "medidas_mitigacao", "texto"],
  ["comunicadoAnpdEm", "comunicado_anpd_em", "dia"],
  ["comunicadoTitularesEm", "comunicado_titulares_em", "dia"],
  ["comunicadoPor", "comunicado_por", "texto"],
  ["criadoPorId", "criado_por_id", "texto"],
  ["criadoEm", "criado_em", "instante"],
  ["atualizadoEm", "atualizado_em", "instante"]
];

export function createPostgresLgpdRepository(pool: Pool): LgpdRepository {
  return {
    solicitacoes: new PostgresRegistros(pool, "solicitacoes_titular", SOLICITACOES, "recebida_em DESC, criado_em DESC"),
    incidentes: new PostgresRegistros(pool, "incidentes", INCIDENTES, "conhecido_em DESC, criado_em DESC")
  };
}
