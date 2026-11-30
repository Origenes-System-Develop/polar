import { PAPEL_ALUNO_LABEL, PRIORIDADE_LABEL, type LinhaRelatorio, type OcorrenciaDetalhada } from "../../services/domain";

const STATUS_LABEL: Record<OcorrenciaDetalhada["status"], string> = {
  REGISTRADA: "Registrada",
  EM_ANALISE: "Em análise",
  RESOLVIDA: "Resolvida",
  ENCERRADA: "Encerrada"
};

// Excel em pt-BR separa colunas por ";".
function celula(valor: string | number): string {
  let texto = String(valor);
  // Evita que o Excel execute texto digitado pelo usuario como formula (CSV injection).
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[";\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

function dataHora(valor: string): string {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(valor));
}

// completa: inclui descricao, local e testemunhas (exportacao restrita a direcao e ao ADM).
export function ocorrenciasParaCsv(ocorrencias: LinhaRelatorio[], completa = false): string {
  // "Registro" agrupa as linhas da mesma ocorrencia (uma por aluno).
  const cabecalho = ["Data", "Registro", "Aluno", "Turma", "Bimestre", "Categoria", "Papel do aluno", "Prioridade", "Status"];
  if (completa) cabecalho.push("Descrição", "Local", "Testemunhas");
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
  // BOM para o Excel reconhecer UTF-8 (acentos).
  return "﻿" + [cabecalho, ...linhas].map((linha) => linha.map(celula).join(";")).join("\r\n");
}

export function baixarCsv(conteudo: string, nomeArquivo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  link.click();
  URL.revokeObjectURL(url);
}
