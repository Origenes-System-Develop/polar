import type { DatabaseClient } from "../database.js";
import { ALUNO_ANONIMIZADO, type Aluno, type AuditLog } from "../../domain.js";
import { trocarMencoes, trocarMencoesEmValor } from "../../utils/mencoes.js";

// O gatilho do banco so aceita trocar a observacao do historico por um texto que comeca assim.
export const TEXTO_REMOVIDO = "[Texto removido: dados pessoais apagados conforme a LGPD.]";
export const MENCAO_REMOVIDA = "[aluno anonimizado]";
export const SOLICITANTE_REMOVIDO = "[removido]";

export interface PedidoAnonimizacao {
  // Cadastro ja sem os dados pessoais.
  aluno: Aluno;
  // Nome e matricula originais, procurados nos textos de outras ocorrencias e na auditoria.
  termos: string[];
}

export interface LinhasAnonimizadas {
  ocorrencias: number;
  historico: number;
  outrasOcorrencias: number;
  auditoria: number;
  solicitacoes: number;
}

export interface AnonimizacaoRepository {
  /** Apaga os dados pessoais do aluno em todas as tabelas e grava a auditoria: tudo ou nada. */
  anonimizar(pedido: PedidoAnonimizacao, registrar: (linhas: LinhasAnonimizadas) => AuditLog): Promise<LinhasAnonimizadas>;
}

export class JsonAnonimizacaoRepository implements AnonimizacaoRepository {
  constructor(private readonly db: DatabaseClient) {}

  async anonimizar(
    { aluno, termos }: PedidoAnonimizacao,
    registrar: (linhas: LinhasAnonimizadas) => AuditLog
  ): Promise<LinhasAnonimizadas> {
    return this.db.transaction((state) => {
      const linhas: LinhasAnonimizadas = {
        ocorrencias: 0,
        historico: 0,
        outrasOcorrencias: 0,
        auditoria: 0,
        solicitacoes: 0
      };
      state.alunos = state.alunos.map((atual) => (atual.id === aluno.id ? aluno : atual));

      // Ocorrencia so dele (ou cujos outros alunos ja foram apagados): o texto sai inteiro. Com
      // outros alunos, saem apenas as mencoes a ele.
      const anonimos = new Set(state.alunos.filter((a) => a.nome === ALUNO_ANONIMIZADO).map((a) => a.id));
      const dele = new Set<string>();
      const compartilhadas = new Set<string>();
      for (const ocorrencia of state.ocorrencias) {
        const envolve = ocorrencia.envolvidos.some((e) => e.alunoId === aluno.id);
        if (envolve && !ocorrencia.envolvidos.every((e) => anonimos.has(e.alunoId))) compartilhadas.add(ocorrencia.id);
        else if (envolve) {
          dele.add(ocorrencia.id);
          Object.assign(ocorrencia, { descricao: TEXTO_REMOVIDO, local: "", testemunhas: "" });
          linhas.ocorrencias += 1;
          continue;
        }
        const descricao = trocarMencoes(ocorrencia.descricao, termos, MENCAO_REMOVIDA);
        const testemunhas = trocarMencoes(ocorrencia.testemunhas ?? "", termos, MENCAO_REMOVIDA);
        if (descricao !== ocorrencia.descricao || testemunhas !== (ocorrencia.testemunhas ?? "")) {
          Object.assign(ocorrencia, { descricao, testemunhas });
          linhas.outrasOcorrencias += 1;
        }
      }
      for (const item of state.ocorrenciaHistorico) {
        if (!item.observacao || item.observacao === TEXTO_REMOVIDO) continue;
        // O banco so aceita trocar a observacao inteira: nas compartilhadas, so a que o cita.
        const cita = compartilhadas.has(item.ocorrenciaId) && trocarMencoes(item.observacao, termos, MENCAO_REMOVIDA) !== item.observacao;
        if (dele.has(item.ocorrenciaId) || cita) {
          item.observacao = TEXTO_REMOVIDO;
          linhas.historico += 1;
        }
      }
      for (const log of state.auditLogs) {
        const metadata = trocarMencoesEmValor(log.metadata, termos, MENCAO_REMOVIDA) as Record<string, unknown>;
        if (JSON.stringify(metadata) !== JSON.stringify(log.metadata)) {
          log.metadata = metadata;
          linhas.auditoria += 1;
        }
      }
      // O pedido fica como prova de atendimento, sem o nome de quem pediu nem o contato. Os da
      // pagina publica ainda sem aluno ligado perdem as mencoes.
      for (const pedido of state.solicitacoes) {
        if (pedido.alunoId === aluno.id) {
          Object.assign(pedido, {
            solicitante: SOLICITANTE_REMOVIDO,
            contato: "",
            alunoInformado: "",
            detalhes: "",
            resposta: trocarMencoes(pedido.resposta, termos, MENCAO_REMOVIDA)
          });
          linhas.solicitacoes += 1;
          continue;
        }
        const alunoInformado = trocarMencoes(pedido.alunoInformado, termos, MENCAO_REMOVIDA);
        const detalhes = trocarMencoes(pedido.detalhes, termos, MENCAO_REMOVIDA);
        if (alunoInformado !== pedido.alunoInformado || detalhes !== pedido.detalhes) {
          Object.assign(pedido, { alunoInformado, detalhes });
          linhas.solicitacoes += 1;
        }
      }
      state.auditLogs.push(registrar(linhas));
      return linhas;
    });
  }
}
