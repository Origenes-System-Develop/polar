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

export async function responderSolicitacao(id: string, situacao: Situacao, resposta: string): Promise<Solicitacao> {
  return (await apiRequest<Dados<Solicitacao>>(`/lgpd/solicitacoes/${id}`, enviar("PATCH", { situacao, resposta }))).data;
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

// "2026-11-29" em "29/11/2026", sem passar por fuso.
export const diaBr = (dia: string): string => dia.split("-").reverse().join("/");
