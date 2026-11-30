import { PapelUsuario, type Incidente, type SituacaoSolicitacao, type SolicitacaoTitular, PAPEIS_DIRECAO } from "../../shared/domain.js";
import type { Repositories } from "../../shared/services.js";
import type { EnviarEmail } from "../../shared/email.js";
import { badRequest, notFound } from "../../shared/errors/app-error.js";
import { lerPrazoGuarda, nomeDaEscola } from "../../shared/escola.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";
import { semEmails } from "../../shared/utils/logs.js";
import { trocarMencoes } from "../../shared/utils/mencoes.js";
import type { AlunosService } from "../alunos/alunos.service.js";
import { type DadosIncidente, type NovaSolicitacao, PedidoPublico } from "./lgpd.types.js";

// Art. 19, II: declaracao completa em ate 15 dias do requerimento.
export const PRAZO_RESPOSTA_DIAS = 15;
const AVISO_PREVIO_DIAS = 3;
const TERCEIRO = "[terceiro]";

function somarDias(dia: string, dias: number): string {
  const data = new Date(`${dia}T00:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

// Dia de hoje em Brasilia.
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export class LgpdService {
  constructor(
    private readonly repos: Repositories,
    private readonly alunos: AlunosService,
    private readonly enviarEmail: EnviarEmail | null,
    private readonly nomeEscolaPadrao: string | undefined
  ) {}

  async listarSolicitacoes(filtro: { situacao?: SituacaoSolicitacao | undefined; vencendo?: string | undefined }) {
    const limite = somarDias(hoje(), AVISO_PREVIO_DIAS);
    const achadas = (await this.repos.lgpd.solicitacoes.list()).filter(
      (item) =>
        (!filtro.situacao || item.situacao === filtro.situacao) &&
        (!filtro.vencendo || (item.situacao === "ABERTA" && item.prazoEm <= limite))
    );
    // Do pedido mais novo para o mais antigo, nos dois bancos.
    return achadas.sort((a, b) => b.recebidaEm.localeCompare(a.recebidaEm) || b.criadoEm.localeCompare(a.criadoEm));
  }

  async registrarSolicitacao(dados: NovaSolicitacao, usuarioId: string): Promise<SolicitacaoTitular> {
    if (dados.alunoId && !(await this.repos.alunos.findById(dados.alunoId))) {
      throw badRequest("Aluno nao encontrado.");
    }
    if (dados.recebidaEm > hoje()) {
      throw badRequest("A data do pedido nao pode ser no futuro.");
    }
    const agora = agoraIso();
    const solicitacao: SolicitacaoTitular = {
      id: novoId(),
      ...dados,
      prazoEm: somarDias(dados.recebidaEm, PRAZO_RESPOSTA_DIAS),
      situacao: "ABERTA",
      resposta: "",
      responsavelId: null,
      concluidaEm: null,
      criadoPorId: usuarioId,
      criadoEm: agora,
      atualizadoEm: agora
    };
    await this.repos.lgpd.solicitacoes.create(solicitacao);
    await this.registrar(usuarioId, "SOLICITACAO_REGISTRADA", "solicitacoes", solicitacao.id, { tipo: solicitacao.tipo });
    return solicitacao;
  }

  // Pedido feito pela pagina publica. Nada e entregue por aqui: a equipe confirma quem pediu.
  async registrarPedidoPublico({ site, ...dados }: PedidoPublico): Promise<{ protocolo: string; prazoEm: string }> {
    const recebidaEm = hoje();
    const prazoEm = somarDias(recebidaEm, PRAZO_RESPOSTA_DIAS);
    const id = novoId();
    // Armadilha preenchida: responde como se tivesse aceitado, sem gravar.
    if (site) return { protocolo: id.slice(0, 8), prazoEm };
    const agora = agoraIso();
    await this.repos.lgpd.solicitacoes.create({
      id,
      ...dados,
      alunoId: null,
      recebidaEm,
      prazoEm,
      situacao: "ABERTA",
      resposta: "",
      responsavelId: null,
      concluidaEm: null,
      criadoPorId: null,
      criadoEm: agora,
      atualizadoEm: agora
    });
    await this.registrar(null, "SOLICITACAO_REGISTRADA", "solicitacoes", id, { tipo: dados.tipo, ator: "titular" });
    await this.avisarPedido();
    return { protocolo: id.slice(0, 8), prazoEm };
  }

  // Sem dado pessoal no e-mail: o pedido se le dentro do sistema. Falha de envio nao desfaz o pedido.
  private async avisarPedido(): Promise<void> {
    if (!this.enviarEmail) return;
    const destinos = (await this.repos.users.list()).filter(
      (u) => u.ativo && (u.papel === PapelUsuario.ADM || PAPEIS_DIRECAO.includes(u.papel))
    );
    const envios = await Promise.allSettled(
      destinos.map((u) =>
        this.enviarEmail!({
          para: u.email,
          assunto: "Novo pedido sobre dados no Polar",
          texto: `Chegou um pedido pela página de privacidade. O prazo de resposta é de ${PRAZO_RESPOSTA_DIAS} dias. Abra "Pedidos sobre dados" no Polar.`
        })
      )
    );
    for (const envio of envios) {
      if (envio.status === "rejected") console.error("Falha ao avisar o pedido sobre dados:", semEmails(String(envio.reason)));
    }
  }

  async atualizarSolicitacao(
    id: string,
    dados: { situacao: SituacaoSolicitacao; resposta: string; alunoId?: string | null | undefined },
    usuarioId: string
  ): Promise<SolicitacaoTitular> {
    if (dados.alunoId && !(await this.repos.alunos.findById(dados.alunoId))) {
      throw badRequest("Aluno nao encontrado.");
    }
    const atual = await this.repos.lgpd.solicitacoes.findById(id);
    if (!atual) throw notFound("Solicitacao nao encontrada.");
    if (dados.situacao !== "ABERTA" && dados.resposta.length < 3) {
      throw badRequest(dados.situacao === "NEGADA" ? "Informe a justificativa da recusa." : "Informe a resposta dada.");
    }
    const agora = agoraIso();
    const concluida = dados.situacao !== "ABERTA";
    const salva = await this.repos.lgpd.solicitacoes.update({
      ...atual,
      situacao: dados.situacao,
      resposta: dados.resposta,
      alunoId: dados.alunoId === undefined ? atual.alunoId : dados.alunoId,
      responsavelId: usuarioId,
      concluidaEm: concluida ? agora : null,
      atualizadoEm: agora
    });
    await this.registrar(usuarioId, "SOLICITACAO_ATUALIZADA", "solicitacoes", id, { situacao: dados.situacao });
    return salva;
  }

  async listarIncidentes(): Promise<Incidente[]> {
    const todos = await this.repos.lgpd.incidentes.list();
    return todos.sort((a, b) => b.conhecidoEm.localeCompare(a.conhecidoEm) || b.criadoEm.localeCompare(a.criadoEm));
  }

  async registrarIncidente(dados: DadosIncidente, usuarioId: string): Promise<Incidente> {
    const agora = agoraIso();
    const incidente = await this.repos.lgpd.incidentes.create({
      id: novoId(),
      ...dados,
      criadoPorId: usuarioId,
      criadoEm: agora,
      atualizadoEm: agora
    });
    await this.registrar(usuarioId, "INCIDENTE_REGISTRADO", "incidentes", incidente.id, {});
    return incidente;
  }

  async atualizarIncidente(id: string, dados: DadosIncidente, usuarioId: string): Promise<Incidente> {
    const atual = await this.repos.lgpd.incidentes.findById(id);
    if (!atual) throw notFound("Incidente nao encontrado.");
    const salvo = await this.repos.lgpd.incidentes.update({ ...atual, ...dados, atualizadoEm: agoraIso() });
    await this.registrar(usuarioId, "INCIDENTE_ATUALIZADO", "incidentes", id, {});
    return salvo;
  }

  // Direito de acesso (art. 18, II): tudo do aluno, sem os nomes de terceiros. A busca de nomes e
  // textual, por isso o arquivo avisa para revisar antes de entregar.
  async exportarAluno(alunoId: string, usuarioId: string) {
    const aluno = await this.alunos.get(alunoId);
    const [todosAlunos, usuarios, ocorrencias, turma] = await Promise.all([
      this.repos.alunos.list(),
      this.repos.users.list(),
      this.repos.ocorrencias.list(),
      this.repos.turmas.findById(aluno.turmaId)
    ]);
    const proprios = new Set([aluno.nome, aluno.matricula, aluno.responsavelNome].map((t) => t.toLowerCase()));
    const terceiros = [
      ...todosAlunos.filter((a) => a.id !== alunoId).flatMap((a) => [a.nome, a.matricula, a.responsavelNome]),
      ...usuarios.map((u) => u.nome)
    ].filter((termo) => termo && !proprios.has(termo.toLowerCase()));
    const limpar = (texto: string | null | undefined) => (texto ? trocarMencoes(texto, terceiros, TERCEIRO) : "");
    const papelDe = new Map(usuarios.map((u) => [u.id, u.papel]));

    const registros = await Promise.all(
      ocorrencias
        .flatMap((o) => o.envolvidos.filter((e) => e.alunoId === alunoId).map((dele) => ({ o, dele })))
        .map(async ({ o, dele }) => ({
          registradaEm: o.criadoEm,
          categoria: o.categoria,
          papelDoAluno: dele.papel,
          // Quantos outros alunos estao no mesmo registro, sem dizer quem.
          outrosAlunosEnvolvidos: o.envolvidos.length - 1,
          prioridade: o.prioridade,
          bimestre: o.bimestre,
          situacao: o.status,
          descricao: limpar(o.descricao),
          local: limpar(o.local),
          // Testemunhas sao terceiros por definicao.
          testemunhas: o.testemunhas ? TERCEIRO : "",
          cienciaDoResponsavelEm: dele.cienciaEm ?? null,
          historico: (await this.repos.ocorrencias.listHistorico(o.id)).map((h) => ({
            em: h.criadoEm,
            situacao: h.status,
            acao: h.acao,
            observacao: limpar(h.observacao),
            perfilDeQuemFez: papelDe.get(h.usuarioId) ?? null
          })),
          avisos: (await this.repos.notificacoesOcorrencia.listByOcorrencia(o.id))
            // Os avisos aos outros responsaveis nao sao dados deste aluno.
            .filter((n) => !n.alunoId || n.alunoId === alunoId)
            .map((n) => ({
            em: n.criadoEm,
            destinatario: n.destinatario,
            resultado: n.resultado
          }))
        }))
    );

    await this.registrar(usuarioId, "ALUNO_DADOS_EXPORTADOS", "alunos", alunoId, { ocorrencias: registros.length });
    return {
      geradoEm: agoraIso(),
      escola: await nomeDaEscola(this.repos.configuracoes, this.nomeEscolaPadrao),
      revisarAntesDeEntregar:
        "Os nomes de outras pessoas cadastradas foram trocados por [terceiro] por busca de texto. Apelidos, abreviacoes e nomes de quem nao esta cadastrado nao sao encontrados.",
      aluno: {
        nome: aluno.nome,
        matricula: aluno.matricula,
        turma: turma?.nome ?? "",
        responsavelNome: aluno.responsavelNome,
        responsavelContato: aluno.responsavelContato,
        responsavelEmail: aluno.responsavelEmail,
        ativo: aluno.ativo,
        cadastradoEm: aluno.criadoEm
      },
      consentimento: aluno.consentimentoEm ? { registradoEm: aluno.consentimentoEm, termo: aluno.consentimentoTermo ?? "" } : null,
      ocorrencias: registros
    };
  }

  // Tarefa mensal: aplica o prazo de guarda definido em Configuracoes e avisa a administracao.
  async aplicarPrazoDeGuarda(): Promise<{ anos: number | null; anonimizados: number }> {
    const anos = await lerPrazoGuarda(this.repos.configuracoes);
    if (anos === null) return { anos, anonimizados: 0 };
    const anonimizados = await this.alunos.anonimizarInativos(anos, null);
    if (anonimizados > 0) await this.avisarAdministracao(anos, anonimizados);
    return { anos, anonimizados };
  }

  private async avisarAdministracao(anos: number, quantidade: number): Promise<void> {
    if (!this.enviarEmail) return;
    const adms = (await this.repos.users.list()).filter((u) => u.ativo && u.papel === PapelUsuario.ADM);
    const envios = await Promise.allSettled(
      adms.map((adm) =>
        this.enviarEmail!({
          para: adm.email,
          assunto: "Prazo de guarda aplicado no Polar",
          texto: `Os dados pessoais de ${quantidade} aluno(s) desativado(s) há mais de ${anos} ano(s) foram apagados. Os registros estão em Auditoria.`
        })
      )
    );
    for (const envio of envios) {
      if (envio.status === "rejected") console.error("Falha ao avisar o prazo de guarda:", semEmails(String(envio.reason)));
    }
  }

  private async registrar(
    usuarioId: string | null,
    acao: string,
    entidade: string,
    entidadeId: string,
    metadata: Record<string, unknown>
  ): Promise<void> {
    await this.repos.audit.create({ id: novoId(), usuarioId, acao, entidade, entidadeId, metadata, criadoEm: agoraIso() });
  }
}
