import { apiRequest } from "./api";
import type {
  Aluno,
  AlunoComResumoOcorrencias,
  AlunoDetalhado,
  AlunoTurmaHistorico,
  AlunoDetalhadoComResumoOcorrencias,
  ApiData,
  CreateAlunoPayload,
  CreateOcorrenciaPayload,
  CreateTurmaPayload,
  CreateUsuarioPayload,
  Consentimento,
  CursosTecnicos,
  DadosEscola,
  DashboardResumo,
  MovimentacaoRecente,
  NotificacaoOcorrencia,
  Ocorrencia,
  OcorrenciaDetalhada,
  OcorrenciaHistorico,
  RelatorioOcorrencias,
  RelatorioOcorrenciasFiltro,
  StatusOcorrencia,
  Turma,
  UpdateAlunoPayload,
  UpdateOcorrenciaPayload,
  UpdateTurmaPayload,
  UpdateUsuarioPayload,
  Usuario,
  AvisoResponsavel,
  DadosPublicosEscola,
  Categoria,
  DadosPrivacidade,
  LinhaRelatorio
} from "./domain";

function turmaName(turmas: Turma[], turmaId: string): string {
  return turmas.find((turma) => turma.id === turmaId)?.nome ?? "Turma nao encontrada";
}

function alunoDetalhado<T extends Aluno>(aluno: T, turmas: Turma[]): T & { turma: string } {
  return {
    ...aluno,
    turma: turmaName(turmas, aluno.turmaId)
  };
}



function ocorrenciaDetalhada(ocorrencia: Ocorrencia, alunos: Aluno[], turmas: Turma[]): OcorrenciaDetalhada {
  const porId = new Map(alunos.map((item) => [item.id, item]));
  const envolvidos = ocorrencia.envolvidos.map((envolvido) => {
    const aluno = porId.get(envolvido.alunoId);
    return {
      ...envolvido,
      nome: aluno?.nome ?? "Aluno nao encontrado",
      turma: aluno ? turmaName(turmas, aluno.turmaId) : "Turma nao encontrada"
    };
  });
  const [primeiro, ...outros] = envolvidos;
  return {
    ...ocorrencia,
    alunos: envolvidos,
    aluno: `${primeiro?.nome ?? "Aluno nao encontrado"}${outros.length ? ` e mais ${outros.length}` : ""}`,
    turma: [...new Set(envolvidos.map((e) => e.turma))].join(", ")
  };
}

export interface CopiarAnoTurmaPayload {
  origemId: string;
  nome: string;
  turno: string;
  tipoEnsino?: "REGULAR" | "TECNICO";
  alunos: string[];
}

export interface CopiarAnoLetivoPayload {
  anoOrigem: number;
  anoDestino: number;
  turmas: CopiarAnoTurmaPayload[];
}

export async function copiarAnoLetivo(
  payload: CopiarAnoLetivoPayload
): Promise<Turma[]> {
  const response = await apiRequest<ApiData<Turma[]>>("/turmas/copiar-ano", {
    method: "POST",
    body: JSON.stringify(payload)
  });

  return response.data;
}

export async function listHistoricoTurmas(
  alunoId: string
): Promise<AlunoTurmaHistorico[]> {
  const response = await apiRequest<ApiData<AlunoTurmaHistorico[]>>(
    `/alunos/${alunoId}/historico-turmas`
  );

  return response.data;
}

export async function listTurmas(): Promise<Turma[]> {
  const response = await apiRequest<ApiData<Turma[]>>("/turmas");
  return response.data;
}

export async function createTurma(payload: CreateTurmaPayload): Promise<Turma> {
  const response = await apiRequest<ApiData<Turma>>("/turmas", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  return response.data;
}

export async function updateTurma(id: string, payload: UpdateTurmaPayload): Promise<Turma> {
  const response = await apiRequest<ApiData<Turma>>(`/turmas/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
  return response.data;
}

export async function listAlunos(): Promise<AlunoComResumoOcorrencias[]> {
  const response = await apiRequest<ApiData<AlunoComResumoOcorrencias[]>>("/alunos");
  return response.data;
}

export async function createAluno(payload: CreateAlunoPayload): Promise<Aluno> {
  const response = await apiRequest<ApiData<Aluno>>("/alunos", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  return response.data;
}

// Mesmo texto que a API grava no lugar do nome (alunos.service.ts).
export const ALUNO_ANONIMIZADO = "Aluno anonimizado";

export async function anonimizarAluno(id: string): Promise<Aluno> {
  return (await apiRequest<ApiData<Aluno>>(`/alunos/${id}/anonimizar`, { method: "POST" })).data;
}

export async function anonimizarAlunosInativos(anos: number): Promise<number> {
  const response = await apiRequest<ApiData<{ anonimizados: number }>>("/alunos/anonimizar-inativos", {
    method: "POST",
    body: JSON.stringify({ anos })
  });
  return response.data.anonimizados;
}

export async function updateAluno(id: string, payload: UpdateAlunoPayload): Promise<Aluno> {
  const response = await apiRequest<ApiData<Aluno>>(`/alunos/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
  return response.data;
}

export async function getAluno(id: string): Promise<Aluno> {
  const response = await apiRequest<ApiData<Aluno>>(`/alunos/${id}`);
  return response.data;
}

export async function listAlunosDetalhados(): Promise<AlunoDetalhadoComResumoOcorrencias[]> {
  const [alunos, turmas] = await Promise.all([listAlunos(), listTurmas()]);
  return alunos.map((aluno) => alunoDetalhado(aluno, turmas));
}

export async function getAlunoDetalhado(id: string): Promise<AlunoDetalhado> {
  const [aluno, turmas] = await Promise.all([getAluno(id), listTurmas()]);
  return alunoDetalhado(aluno, turmas);
}

export async function listCategoriasAtivas(): Promise<Categoria[]> {
  return (await apiRequest<ApiData<Categoria[]>>("/categorias")).data;
}

// Nomes das categorias ativas, na ordem do formulario.
export async function listCategorias(): Promise<string[]> {
  return (await listCategoriasAtivas()).map((categoria) => categoria.nome);
}

export async function listOcorrencias(): Promise<Ocorrencia[]> {
  const response = await apiRequest<ApiData<Ocorrencia[]>>("/ocorrencias");
  return response.data;
}

export async function getOcorrencia(id: string): Promise<Ocorrencia> {
  const response = await apiRequest<ApiData<Ocorrencia>>(`/ocorrencias/${id}`);
  return response.data;
}

export async function listOcorrenciasDetalhadas(): Promise<OcorrenciaDetalhada[]> {
  const [ocorrencias, alunos, turmas] = await Promise.all([listOcorrencias(), listAlunos(), listTurmas()]);
  return ocorrencias.map((ocorrencia) => ocorrenciaDetalhada(ocorrencia, alunos, turmas));
}

export async function getOcorrenciaDetalhada(id: string): Promise<OcorrenciaDetalhada> {
  const [ocorrencia, alunos, turmas] = await Promise.all([getOcorrencia(id), listAlunos(), listTurmas()]);
  return ocorrenciaDetalhada(ocorrencia, alunos, turmas);
}

export async function listHistoricoOcorrencia(id: string): Promise<OcorrenciaHistorico[]> {
  const response = await apiRequest<ApiData<OcorrenciaHistorico[]>>(`/ocorrencias/${id}/historico`);
  return response.data;
}

// A ciencia do responsavel de um aluno.
export interface CienciaResponsavel {
  alunoId: string;
  aluno: string;
  caminho: string | null;
  expiraEm: string;
  cienciaEm: string | null;
  responsavelNome: string;
  responsavelContato: string;
  responsavelEmail: string;
}

// Um item por aluno da ocorrencia (os campos soltos repetem o aluno pedido, ou o primeiro).
export interface CienciaOcorrencia extends CienciaResponsavel {
  responsaveis: CienciaResponsavel[];
}

export async function getCienciaOcorrencia(id: string): Promise<CienciaOcorrencia> {
  return (await apiRequest<ApiData<CienciaOcorrencia>>(`/ocorrencias/${id}/ciencia`)).data;
}

// Pagina publica do responsavel (sem login): o caminho ja traz id e assinatura.
export interface ResumoCiencia {
  escola: string | null;
  aluno: string;
  data: string;
  categoria: string | null;
  encarregadoEmail: string;
  cienciaEm: string | null;
}

export async function getResumoCiencia(id: string, assinatura: string): Promise<ResumoCiencia> {
  return (await apiRequest<ApiData<ResumoCiencia>>(`/ciencia/${encodeURIComponent(id)}/${encodeURIComponent(assinatura)}`)).data;
}

export async function confirmarCiencia(id: string, assinatura: string): Promise<ResumoCiencia> {
  return (
    await apiRequest<ApiData<ResumoCiencia>>(`/ciencia/${encodeURIComponent(id)}/${encodeURIComponent(assinatura)}`, { method: "POST" })
  ).data;
}

export async function listNotificacoesOcorrencia(id: string): Promise<NotificacaoOcorrencia[]> {
  const response = await apiRequest<ApiData<NotificacaoOcorrencia[]>>(`/ocorrencias/${id}/notificacoes`);
  return response.data;
}

export async function createOcorrencia(payload: CreateOcorrenciaPayload): Promise<Ocorrencia> {
  const response = await apiRequest<ApiData<Ocorrencia>>("/ocorrencias", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  return response.data;
}

export async function updateOcorrencia(id: string, payload: UpdateOcorrenciaPayload): Promise<Ocorrencia> {
  const response = await apiRequest<ApiData<Ocorrencia>>(`/ocorrencias/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
  return response.data;
}

export async function updateOcorrenciaStatus(
  id: string,
  status: StatusOcorrencia,
  observacao?: string
): Promise<Ocorrencia> {
  const response = await apiRequest<ApiData<Ocorrencia>>(`/ocorrencias/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify(observacao?.trim() ? { status, observacao: observacao.trim() } : { status })
  });
  return response.data;
}

export async function getDashboardResumo(): Promise<DashboardResumo> {
  const response = await apiRequest<ApiData<DashboardResumo>>("/dashboard/resumo");
  return response.data;
}

export async function listMovimentacoesRecentes(): Promise<MovimentacaoRecente[]> {
  const response = await apiRequest<ApiData<MovimentacaoRecente[]>>("/dashboard/movimentacoes-recentes");
  return response.data;
}

export async function getRelatorioOcorrencias(filtro: RelatorioOcorrenciasFiltro = {}): Promise<RelatorioOcorrencias> {
  const query = new URLSearchParams();
  if (filtro.turmaId) query.set("turmaId", filtro.turmaId);
  if (filtro.dataInicio) query.set("dataInicio", filtro.dataInicio);
  if (filtro.dataFim) query.set("dataFim", filtro.dataFim);
  if (filtro.bimestre) query.set("bimestre", String(filtro.bimestre));
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  const response = await apiRequest<ApiData<RelatorioOcorrencias>>(`/relatorios/ocorrencias${suffix}`);
  return response.data;
}

export async function listUsuarios(): Promise<Usuario[]> {
  const response = await apiRequest<ApiData<Usuario[]>>("/usuarios");
  return response.data;
}

// A API gera a senha provisoria e a devolve so nesta resposta.
export async function createUsuario(payload: CreateUsuarioPayload): Promise<{ usuario: Usuario; senhaTemporaria: string }> {
  const response = await apiRequest<ApiData<Usuario> & { senhaTemporaria: string }>("/usuarios", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  return { usuario: response.data, senhaTemporaria: response.senhaTemporaria };
}

// Senha esquecida: a direcao gera uma provisoria; ela volta so nesta resposta.
export async function redefinirSenhaUsuario(id: string): Promise<string> {
  const response = await apiRequest<{ senhaTemporaria: string }>(`/usuarios/${id}/redefinir-senha`, { method: "POST" });
  return response.senhaTemporaria;
}

export async function updateUsuario(id: string, payload: UpdateUsuarioPayload): Promise<Usuario> {
  const response = await apiRequest<ApiData<Usuario>>(`/usuarios/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
  return response.data;
}

export async function getEscola(): Promise<DadosEscola> {
  return (await apiRequest<ApiData<DadosEscola>>("/escola")).data;
}

export async function definirCursosTecnicos(valor: CursosTecnicos): Promise<CursosTecnicos> {
  const response = await apiRequest<ApiData<CursosTecnicos>>("/escola/cursos-tecnicos", { method: "PUT", body: JSON.stringify(valor) });
  return response.data;
}

export interface RegistroAuditoria {
  id: string;
  usuarioId: string | null;
  usuarioNome: string | null;
  acao: string;
  entidade: string;
  entidadeId: string | null;
  metadata: Record<string, unknown>;
  criadoEm: string;
}

export interface PaginaAuditoria {
  data: RegistroAuditoria[];
  total: number;
  pagina: number;
  limite: number;
}

export async function consultarAuditoria(filtro: Record<string, string | number>): Promise<PaginaAuditoria> {
  const query = new URLSearchParams();
  for (const [chave, valor] of Object.entries(filtro)) {
    if (valor !== "") query.set(chave, String(valor));
  }
  return apiRequest<PaginaAuditoria>(`/auditoria?${query.toString()}`);
}

export async function definirPrazoAuditoria(anos: number | null): Promise<number | null> {
  const response = await apiRequest<ApiData<{ anos: number | null }>>("/escola/prazo-auditoria", {
    method: "PUT",
    body: JSON.stringify({ anos })
  });
  return response.data.anos;
}

// Os arquivos e o link saem do sistema pelo navegador: a API anota antes.
export async function registrarExportacao(formato: "csv" | "xlsx" | "pdf", filtros: RelatorioOcorrenciasFiltro): Promise<void> {
  await apiRequest("/relatorios/exportacoes", { method: "POST", body: JSON.stringify({ formato, filtros }) });
}

// Exportacao completa (direcao e ADM): a API anota e so entao devolve as linhas com o texto.
export async function exportarCompleto(formato: "csv" | "xlsx", filtros: RelatorioOcorrenciasFiltro): Promise<LinhaRelatorio[]> {
  const response = await apiRequest<ApiData<LinhaRelatorio[]>>("/relatorios/exportacoes", {
    method: "POST",
    body: JSON.stringify({ formato, filtros, completa: true })
  });
  return response.data;
}

export async function registrarCompartilhamento(ocorrenciaId: string, canal: "copiar" | "whatsapp", alunoId: string): Promise<void> {
  await apiRequest(`/ocorrencias/${ocorrenciaId}/ciencia/compartilhamento`, { method: "POST", body: JSON.stringify({ canal, alunoId }) });
}

export async function renovarLinkCiencia(ocorrenciaId: string, alunoId: string): Promise<CienciaOcorrencia> {
  return (
    await apiRequest<ApiData<CienciaOcorrencia>>(`/ocorrencias/${ocorrenciaId}/ciencia/novo-link`, {
      method: "POST",
      body: JSON.stringify({ alunoId })
    })
  ).data;
}

export async function definirAvisoResponsavel(valor: AvisoResponsavel): Promise<AvisoResponsavel> {
  const response = await apiRequest<ApiData<AvisoResponsavel>>("/escola/aviso-responsavel", {
    method: "PUT",
    body: JSON.stringify(valor)
  });
  return response.data;
}

export async function definirPrivacidade(valor: DadosPrivacidade): Promise<DadosPrivacidade> {
  const response = await apiRequest<ApiData<DadosPrivacidade>>("/escola/privacidade", { method: "PUT", body: JSON.stringify(valor) });
  return response.data;
}

export async function listTodasCategorias(): Promise<Categoria[]> {
  return (await apiRequest<ApiData<Categoria[]>>("/categorias/todas")).data;
}

export async function criarCategoria(nome: string): Promise<Categoria> {
  return (await apiRequest<ApiData<Categoria>>("/categorias", { method: "POST", body: JSON.stringify({ nome }) })).data;
}

export async function definirCategoriaExigePapel(id: string, exigePapelAluno: boolean): Promise<Categoria> {
  const response = await apiRequest<ApiData<Categoria>>(`/categorias/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ exigePapelAluno })
  });
  return response.data;
}

export async function definirCategoriaAtiva(id: string, ativa: boolean): Promise<Categoria> {
  const response = await apiRequest<ApiData<Categoria>>(`/categorias/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ ativa })
  });
  return response.data;
}

// So e verdadeiro quando o servidor tem e-mail configurado.
export async function getEscolaPublica(): Promise<DadosPublicosEscola> {
  return (await apiRequest<ApiData<DadosPublicosEscola>>("/publico/escola")).data;
}

export async function pedirNovaSenha(email: string): Promise<void> {
  await apiRequest("/auth/esqueci-senha", { method: "POST", body: JSON.stringify({ email }) });
}

export async function criarNovaSenha(token: string, novaSenha: string): Promise<void> {
  await apiRequest("/auth/redefinir-senha", { method: "POST", body: JSON.stringify({ token, novaSenha }) });
}

export async function definirPrazoGuarda(anos: number | null): Promise<number | null> {
  const response = await apiRequest<ApiData<{ anos: number | null }>>("/escola/prazo-guarda", {
    method: "PUT",
    body: JSON.stringify({ anos })
  });
  return response.data.anos;
}

export async function definirConsentimento(valor: Consentimento): Promise<Consentimento> {
  return (await apiRequest<ApiData<Consentimento>>("/escola/consentimento", { method: "PUT", body: JSON.stringify(valor) })).data;
}

export async function definirConsentimentoDoAluno(alunoId: string, dado: boolean): Promise<void> {
  await apiRequest(`/alunos/${alunoId}/consentimento`, { method: dado ? "POST" : "DELETE" });
}

export async function retificarOcorrencia(id: string, texto: string): Promise<void> {
  await apiRequest(`/ocorrencias/${id}/retificacoes`, { method: "POST", body: JSON.stringify({ texto }) });
}

export async function resumoParaConviva(id: string, comRelato: boolean): Promise<string> {
  const resposta = await apiRequest<ApiData<{ texto: string }>>(`/ocorrencias/${id}/resumo-conviva`, {
    method: "POST",
    body: JSON.stringify({ comRelato })
  });
  return resposta.data.texto;
}
