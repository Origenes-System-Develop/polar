import { apiRequest } from "../../services/api";

export const TIPOS_SOLICITACAO = {
  CONFIRMACAO: "Confirmar se há tratamento",
  ACESSO: "Ver os dados",
  CORRECAO: "Corrigir dados",
  ANONIMIZACAO_BLOQUEIO_ELIMINACAO: "Anonimizar, bloquear ou apagar",
  PORTABILIDADE: "Levar os dados a outro serviço",
  ELIMINACAO_CONSENTIMENTO: "Apagar dados tratados com consentimento",
  INFORMACAO_COMPARTILHAMENTO: "Saber com quem foram compartilhados",
  INFORMACAO_CONSENTIMENTO: "Saber o que acontece sem consentimento",
  REVOGACAO_CONSENTIMENTO: "Revogar o consentimento"
} as const;

export const SITUACOES = { ABERTA: "Aberta", ATENDIDA: "Atendida", NEGADA: "Negada" } as const;

export type Situacao = keyof typeof SITUACOES;

export interface Solicitacao {
  id: string;
  tipo: keyof typeof TIPOS_SOLICITACAO;
  alunoId: string | null;
  solicitante: string;
  vinculo: string;
  // Preenchidos nos pedidos feitos pela pagina publica.
  contato?: string;
  alunoInformado?: string;
  detalhes?: string;
  criadoPorId?: string | null;
  recebidaEm: string;
  prazoEm: string;
  situacao: Situacao;
  resposta: string;
}

export type NovaSolicitacao = Pick<Solicitacao, "tipo" | "alunoId" | "solicitante" | "vinculo" | "recebidaEm">;

export interface DadosIncidente {
  conhecidoEm: string;
  naturezaDados: string;
  titulares: string;
  medidasSeguranca: string;
  riscos: string;
  motivoDemora: string;
  medidasMitigacao: string;
  comunicadoAnpdEm: string | null;
  comunicadoTitularesEm: string | null;
  comunicadoPor: string;
}

export type Incidente = DadosIncidente & { id: string };

type Dados<T> = { data: T };
const enviar = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export async function listarSolicitacoes(filtro: "todas" | "abertas" | "vencendo"): Promise<Solicitacao[]> {
  const query = filtro === "abertas" ? "?situacao=ABERTA" : filtro === "vencendo" ? "?vencendo=1" : "";
  return (await apiRequest<Dados<Solicitacao[]>>(`/lgpd/solicitacoes${query}`)).data;
}

export async function registrarSolicitacao(dados: NovaSolicitacao): Promise<Solicitacao> {
  return (await apiRequest<Dados<Solicitacao>>("/lgpd/solicitacoes", enviar("POST", dados))).data;
}

export async function responderSolicitacao(id: string, situacao: Situacao, resposta: string, alunoId?: string | null): Promise<Solicitacao> {
  const corpo = { situacao, resposta, ...(alunoId !== undefined && { alunoId }) };
  return (await apiRequest<Dados<Solicitacao>>(`/lgpd/solicitacoes/${id}`, enviar("PATCH", corpo))).data;
}

export type PedidoPublico = Pick<Solicitacao, "tipo" | "solicitante" | "vinculo"> & {
  contato: string;
  alunoInformado: string;
  detalhes: string;
  // Armadilha contra envio automatico: fica vazio.
  site: string;
};

export async function enviarPedidoPublico(dados: PedidoPublico): Promise<{ protocolo: string; prazoEm: string }> {
  return (await apiRequest<Dados<{ protocolo: string; prazoEm: string }>>("/publico/solicitacoes", enviar("POST", dados))).data;
}

export async function exportarDadosDoAluno(alunoId: string): Promise<unknown> {
  return (await apiRequest<Dados<unknown>>(`/lgpd/alunos/${alunoId}/exportacao`)).data;
}

export async function listarIncidentes(): Promise<Incidente[]> {
  return (await apiRequest<Dados<Incidente[]>>("/lgpd/incidentes")).data;
}

export async function salvarIncidente(dados: DadosIncidente, id?: string): Promise<Incidente> {
  const resposta = await apiRequest<Dados<Incidente>>(id ? `/lgpd/incidentes/${id}` : "/lgpd/incidentes", enviar(id ? "PUT" : "POST", dados));
  return resposta.data;
}

export async function encerrarTodasAsSessoes(): Promise<void> {
  await apiRequest("/usuarios/encerrar-sessoes", { method: "POST" });
}

// Arquivo JSON com tudo do aluno, para entregar a quem pediu.
export async function baixarDadosDoAluno(alunoId: string): Promise<void> {
  const conteudo = await exportarDadosDoAluno(alunoId);
  const url = URL.createObjectURL(new Blob([JSON.stringify(conteudo, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `dados-do-aluno-${alunoId.slice(0, 8)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

// "2026-11-29" em "29/11/2026", sem passar por fuso.
export const diaBr = (dia: string): string => dia.split("-").reverse().join("/");
