import type { Pool, PoolClient } from "pg";
import type { AuditLog } from "../../domain.js";
import {
  MENCAO_REMOVIDA,
  SOLICITANTE_REMOVIDO,
  TEXTO_REMOVIDO,
  type AnonimizacaoRepository,
  type LinhasAnonimizadas,
  type PedidoAnonimizacao
} from "../repositories/anonimizacao.repository.js";
import { ALUNO_ANONIMIZADO } from "../../domain.js";
import { trocarMencoes, trocarMencoesEmValor } from "../../utils/mencoes.js";
import { PostgresAuditRepository } from "./audit.repository.postgres.js";
import { dbDateTime, withTransaction } from "./postgres-client.js";

export class PostgresAnonimizacaoRepository implements AnonimizacaoRepository {
  private readonly audit: PostgresAuditRepository;

  constructor(private readonly pool: Pool) {
    this.audit = new PostgresAuditRepository(pool);
  }

  async anonimizar(
    { aluno, termos }: PedidoAnonimizacao,
    registrar: (linhas: LinhasAnonimizadas) => AuditLog
  ): Promise<LinhasAnonimizadas> {
    return withTransaction(this.pool, async (client) => {
      // Excecao controlada aos gatilhos de "somente inclusao" (database/schema.sql), valida
      // so ate o fim desta transacao.
      await client.query("SELECT set_config('polar.excecao', 'anonimizacao', true)");

      await client.query(
        `UPDATE alunos
           SET nome = $1, matricula = $2, responsavel_nome = $3, responsavel_contato = $4, responsavel_email = $5,
               atualizado_em = $6, consentimento_em = NULL, consentimento_por_id = NULL, consentimento_termo = NULL
         WHERE id = $7`,
        [
          aluno.nome,
          aluno.matricula,
          aluno.responsavelNome,
          aluno.responsavelContato,
          aluno.responsavelEmail,
          dbDateTime(aluno.atualizadoEm),
          aluno.id
        ]
      );
      // Ocorrencia so dele (ou cujos outros alunos ja foram apagados): o texto sai inteiro. Com
      // outros alunos, saem apenas as mencoes a ele.
      const dele = await client.query<{ ocorrencia_id: string; exclusiva: boolean }>(
        `SELECT e.ocorrencia_id,
                NOT EXISTS (SELECT 1 FROM ocorrencia_alunos o2 JOIN alunos a ON a.id = o2.aluno_id
                             WHERE o2.ocorrencia_id = e.ocorrencia_id AND a.nome <> $2) AS exclusiva
           FROM ocorrencia_alunos e WHERE e.aluno_id = $1`,
        [aluno.id, ALUNO_ANONIMIZADO]
      );
      const exclusivas = dele.rows.filter((r) => r.exclusiva).map((r) => r.ocorrencia_id);
      const compartilhadas = dele.rows.filter((r) => !r.exclusiva).map((r) => r.ocorrencia_id);
      const ocorrencias = await client.query(
        "UPDATE ocorrencias SET descricao = $1, local = '', testemunhas = '' WHERE id = ANY($2::bpchar[])",
        [TEXTO_REMOVIDO, exclusivas]
      );
      const historico = await client.query(
        `UPDATE ocorrencia_historico SET observacao = $1
          WHERE id = ANY($2::bpchar[])`,
        [TEXTO_REMOVIDO, await this.observacoesARemover(client, exclusivas, compartilhadas, termos)]
      );

      const linhas: LinhasAnonimizadas = {
        ocorrencias: ocorrencias.rowCount ?? 0,
        historico: historico.rowCount ?? 0,
        outrasOcorrencias: await this.limparOutrasOcorrencias(client, exclusivas, termos),
        auditoria: await this.limparAuditoria(client, termos),
        solicitacoes: await this.limparSolicitacoes(client, aluno.id, termos)
      };
      await this.audit.createWithClient(client, registrar(linhas));
      return linhas;
    });
  }

  // Historico: tudo das exclusivas; das compartilhadas, so as observacoes que citam o aluno (o
  // gatilho so aceita trocar a observacao inteira).
  private async observacoesARemover(client: PoolClient, exclusivas: string[], compartilhadas: string[], termos: string[]): Promise<string[]> {
    const { rows } = await client.query<{ id: string; ocorrencia_id: string; observacao: string }>(
      `SELECT id, ocorrencia_id, observacao FROM ocorrencia_historico
        WHERE ocorrencia_id = ANY($1::bpchar[]) AND observacao IS NOT NULL AND observacao <> $2`,
      [[...exclusivas, ...compartilhadas], TEXTO_REMOVIDO]
    );
    return rows
      .filter((r) => exclusivas.includes(r.ocorrencia_id) || trocarMencoes(r.observacao, termos, MENCAO_REMOVIDA) !== r.observacao)
      .map((r) => r.id);
  }

  // shortcut: le as linhas e compara aqui, a mesma regra do banco em arquivo; uma escola tem poucas
  // mil linhas. Se crescer, filtrar antes no banco com unaccent.
  private async limparOutrasOcorrencias(client: PoolClient, exclusivas: string[], termos: string[]): Promise<number> {
    const { rows } = await client.query<{ id: string; descricao: string; testemunhas: string }>(
      "SELECT id, descricao, testemunhas FROM ocorrencias WHERE NOT (id = ANY($1::bpchar[]))",
      [exclusivas]
    );
    let alteradas = 0;
    for (const row of rows) {
      const descricao = trocarMencoes(row.descricao, termos, MENCAO_REMOVIDA);
      const testemunhas = trocarMencoes(row.testemunhas, termos, MENCAO_REMOVIDA);
      if (descricao === row.descricao && testemunhas === row.testemunhas) continue;
      // testemunhas e VARCHAR(240): o texto trocado pode ser maior que o original.
      await client.query("UPDATE ocorrencias SET descricao = $1, testemunhas = left($2, 240) WHERE id = $3", [
        descricao,
        testemunhas,
        row.id
      ]);
      alteradas += 1;
    }
    return alteradas;
  }

  // O pedido fica como prova de atendimento, sem o nome de quem pediu nem o contato. Os da pagina
  // publica ainda sem aluno ligado perdem as mencoes.
  private async limparSolicitacoes(client: PoolClient, alunoId: string, termos: string[]): Promise<number> {
    const { rows } = await client.query<{ id: string; aluno_id: string | null; resposta: string; aluno_informado: string; detalhes: string }>(
      "SELECT id, aluno_id, resposta, aluno_informado, detalhes FROM solicitacoes_titular"
    );
    let alteradas = 0;
    for (const row of rows) {
      if (row.aluno_id === alunoId) {
        await client.query(
          "UPDATE solicitacoes_titular SET solicitante = $1, contato = '', aluno_informado = '', detalhes = '', resposta = $2 WHERE id = $3",
          [SOLICITANTE_REMOVIDO, trocarMencoes(row.resposta, termos, MENCAO_REMOVIDA), row.id]
        );
        alteradas += 1;
        continue;
      }
      const alunoInformado = trocarMencoes(row.aluno_informado, termos, MENCAO_REMOVIDA);
      const detalhes = trocarMencoes(row.detalhes, termos, MENCAO_REMOVIDA);
      if (alunoInformado === row.aluno_informado && detalhes === row.detalhes) continue;
      await client.query("UPDATE solicitacoes_titular SET aluno_informado = left($1, 120), detalhes = left($2, 600) WHERE id = $3", [
        alunoInformado,
        detalhes,
        row.id
      ]);
      alteradas += 1;
    }
    return alteradas;
  }

  private async limparAuditoria(client: PoolClient, termos: string[]): Promise<number> {
    const { rows } = await client.query<{ id: string; metadata: Record<string, unknown> }>(
      "SELECT id, metadata FROM audit_logs WHERE metadata <> '{}'::jsonb"
    );
    let alteradas = 0;
    for (const row of rows) {
      const metadata = trocarMencoesEmValor(row.metadata, termos, MENCAO_REMOVIDA);
      if (JSON.stringify(metadata) === JSON.stringify(row.metadata)) continue;
      await client.query("UPDATE audit_logs SET metadata = $1 WHERE id = $2", [JSON.stringify(metadata), row.id]);
      alteradas += 1;
    }
    return alteradas;
  }
}
