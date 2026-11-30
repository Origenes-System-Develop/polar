import { PAPEL_ALUNO_LABEL, PRIORIDADE_LABEL, type LinhaRelatorio, type OcorrenciaDetalhada } from "../../services/domain";
import { criarXlsx, type ColunaXlsx } from "./xlsx";

const STATUS_LABEL: Record<OcorrenciaDetalhada["status"], string> = {
  REGISTRADA: "Registrada",
  EM_ANALISE: "Em análise",
  RESOLVIDA: "Resolvida",
  ENCERRADA: "Encerrada"
};

const COLUNAS: ColunaXlsx[] = [
  { titulo: "Data", largura: 17 },
  { titulo: "Registro", largura: 11 },
  { titulo: "Aluno", largura: 28 },
  { titulo: "Turma", largura: 14 },
  { titulo: "Bimestre", largura: 10 },
  { titulo: "Categoria", largura: 24 },
  { titulo: "Papel do aluno", largura: 16 },
  { titulo: "Prioridade", largura: 12 },
  { titulo: "Status", largura: 14 }
];

const COLUNAS_DE_TEXTO: ColunaXlsx[] = [
  { titulo: "Descrição", largura: 60 },
  { titulo: "Local", largura: 22 },
  { titulo: "Testemunhas", largura: 24 }
];

function dataHora(valor: string): string {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(valor));
}

export function ocorrenciasParaXlsx(ocorrencias: LinhaRelatorio[], completa = false): Uint8Array {
  const linhas = ocorrencias.map((item) => [
    dataHora(item.criadoEm),
    item.id.slice(0, 8),
    item.aluno,
    item.turma,
    item.bimestre,
    item.categoria,
    PAPEL_ALUNO_LABEL[item.papelAluno ?? "NAO_INFORMADO"],
    PRIORIDADE_LABEL[item.prioridade],
    STATUS_LABEL[item.status],
    ...(completa ? [item.descricao ?? "", item.local ?? "", item.testemunhas ?? ""] : [])
  ]);
  return criarXlsx("Ocorrências", completa ? [...COLUNAS, ...COLUNAS_DE_TEXTO] : COLUNAS, linhas);
}
