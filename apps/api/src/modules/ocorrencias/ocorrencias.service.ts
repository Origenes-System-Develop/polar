import { AppError, badRequest, conflict, conteudoInadequado, forbidden, notFound } from "../../shared/errors/app-error.js";
import {
  PAPEIS_COORDENACAO,
  PAPEIS_DIRECAO,
  PapelAluno,
  PapelUsuario,
  PrioridadeOcorrencia,
  StatusOcorrencia,
  TipoEnsino,
  type Aluno,
  type DestinatarioNotificacao,
  type NotificacaoOcorrencia,
  type Ocorrencia,
  type OcorrenciaHistorico,
  type ResultadoNotificacao
} from "../../shared/domain.js";
import type { AlunoRepository } from "../../shared/database/repositories/aluno.repository.js";
import type { TurmaRepository } from "../../shared/database/repositories/turma.repository.js";
import type { OcorrenciaRepository } from "../../shared/database/repositories/ocorrencia.repository.js";
import type { NotificacaoOcorrenciaRepository } from "../../shared/database/repositories/notificacao-ocorrencia.repository.js";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { UserRepository } from "../../shared/database/repositories/user.repository.js";
import type { CategoriaRepository } from "../../shared/database/repositories/categoria.repository.js";
import type { EnviarEmail } from "../../shared/email.js";
import { caminhoCiencia, expiracaoCiencia, type LinkCiencia } from "../../shared/ciencia.js";
import { AVISO_PADRAO, lerAvisoResponsavel } from "../../shared/escola.js";
import type { ConfiguracaoRepository } from "../../shared/database/repositories/configuracao.repository.js";
import { randomBytes } from "node:crypto";
import { detectarDadosIdentificaveis } from "./moderacao/dados-identificaveis.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";
import { semEmails } from "../../shared/utils/logs.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { analisarDescricao, sugerirRedacao } from "./moderacao/moderacao-descricao.js";
import { outraContaPodeTratar } from "./quem-trata.js";

const proximoStatus: Record<StatusOcorrencia, StatusOcorrencia | null> = {
  [StatusOcorrencia.REGISTRADA]: StatusOcorrencia.EM_ANALISE,
  [StatusOcorrencia.EM_ANALISE]: StatusOcorrencia.RESOLVIDA,
  [StatusOcorrencia.RESOLVIDA]: StatusOcorrencia.ENCERRADA,
  [StatusOcorrencia.ENCERRADA]: null
};

// As regras que dependem do status rodam duas vezes: antes da gravacao, para falhar
// cedo, e dentro do updater, sobre o registro lido na transacao. So a segunda e
// decisiva: entre a leitura e a gravacao outra sessao pode ter mudado o status (QA-03).
function garantirEditavel(ocorrencia: Ocorrencia): void {
  if (ocorrencia.status !== StatusOcorrencia.REGISTRADA) {
    throw conflict("Ocorrencia so pode ser editada enquanto estiver em REGISTRADA.");
  }
}

// A direcao discorda da resolucao e devolve a ocorrencia para a coordenacao.
function ehDevolucao(ocorrencia: Ocorrencia, status: StatusOcorrencia): boolean {
  return ocorrencia.status === StatusOcorrencia.RESOLVIDA && status === StatusOcorrencia.EM_ANALISE;
}

function garantirTransicao(ocorrencia: Ocorrencia, status: StatusOcorrencia): void {
  if (ocorrencia.status === StatusOcorrencia.ENCERRADA) {
    throw conflict("Ocorrencia encerrada nao pode ser alterada.");
  }
  if (proximoStatus[ocorrencia.status] !== status && !ehDevolucao(ocorrencia, status)) {
    throw conflict("Status nao pode pular etapas.");
  }
}

// Avisa antes de gravar: sem confirmacao a descricao com termos da lista nao e
// salva, e a resposta traz a sugestao. O texto original nunca e alterado aqui.
// Devolve true quando a pessoa confirmou mesmo assim (vai para o audit).
interface AvisoConfirmado {
  termos: string[];
  dadosPessoais?: string[];
}

const AVISO_DADOS =
  "O texto parece ter dado pessoal ou de saude. Tire o que nao for necessario ou confirme para registrar mesmo assim.";

// Confere os campos livres que estao sendo gravados. Devolve o que a pessoa confirmou manter, ou
// null quando nao havia o que confirmar.
function conferirTextos(descricao: string | undefined, testemunhas: string | undefined, confirmou = false): AvisoConfirmado | null {
  const analise = descricao === undefined ? null : analisarDescricao(descricao);
  const termos = analise && !analise.permitido ? analise.termos : [];
  const dadosPessoais = detectarDadosIdentificaveis([descricao ?? "", testemunhas ?? ""]);
  if (!termos.length && !dadosPessoais.length) {
    return null;
  }
  if (!confirmou) {
    const detalhes = { termos, ...(dadosPessoais.length && { dadosPessoais }), sugestao: termos.length ? sugerirRedacao(descricao!) : null };
    throw termos.length ? conteudoInadequado(detalhes) : conteudoInadequado(detalhes, AVISO_DADOS);
  }
  return { termos, ...(dadosPessoais.length && { dadosPessoais }) };
}

export interface OcorrenciaCreateInput {
  alunoId: string;
  categoria: string;
  prioridade: PrioridadeOcorrencia;
  descricao: string;
  local?: string | undefined;
  testemunhas?: string | undefined;
  papelAluno?: PapelAluno | undefined;
  bimestre: number;
  confirmarModeracao?: boolean | undefined;
}

export interface OcorrenciaUpdateInput {
  categoria?: string | undefined;
  prioridade?: PrioridadeOcorrencia | undefined;
  descricao?: string | undefined;
  local?: string | undefined;
  testemunhas?: string | undefined;
  papelAluno?: PapelAluno | undefined;
  confirmarModeracao?: boolean | undefined;
}

/**
 * Escopo de leitura de ocorrencias por papel. Decisao unica, reusada pela listagem,
 * pelo acesso direto por id e pelo dashboard.
 *
 * - `global`: coordenacao, direcao (com os vices) e ADM leem a escola inteira.
 * - `autor`:  professor e funcionario leem apenas o que registraram.
 * - `nenhum`: nega por padrao. Qualquer papel novo cai aqui ate ser decidido
 *   explicitamente.
 */
export type EscopoOcorrencias = { tipo: "global" } | { tipo: "autor"; usuarioId: string } | { tipo: "nenhum" };

export function escopoDeOcorrencias(actor: AuthenticatedUser): EscopoOcorrencias {
  switch (actor.papel) {
    case PapelUsuario.COORDENADOR:
    case PapelUsuario.VICE_COORDENADOR:
    case PapelUsuario.DIRETOR:
    case PapelUsuario.VICE_DIRETOR:
    case PapelUsuario.ADM:
      return { tipo: "global" };
    case PapelUsuario.PROFESSOR:
    case PapelUsuario.FUNCIONARIO:
      return { tipo: "autor", usuarioId: actor.id };
    default:
      return { tipo: "nenhum" };
  }
}

const ORDEM_PRIORIDADE: Record<PrioridadeOcorrencia, number> = { BAIXA: 0, MEDIA: 1, ALTA: 2, URGENTE: 3 };

export class OcorrenciasService {
  constructor(
    private readonly ocorrencias: OcorrenciaRepository,
    private readonly alunos: AlunoRepository,
    private readonly turmas: TurmaRepository,
    private readonly notificacoes: NotificacaoOcorrenciaRepository,
    private readonly audit: AuditRepository,
    private readonly users: UserRepository,
    private readonly categorias: CategoriaRepository,
    private readonly enviarEmail: EnviarEmail | null = null,
    private readonly appUrl?: string,
    private readonly segredoCiencia?: string,
    private readonly configuracoes?: ConfiguracaoRepository
  ) { }

  async list(actor: AuthenticatedUser, bimestre?: number): Promise<Ocorrencia[]> {
    const escopo = escopoDeOcorrencias(actor);

    switch (escopo.tipo) {
      case "global": {
        const ocorrencias = bimestre
          ? await this.ocorrencias.listByBimestre(bimestre)
          : await this.ocorrencias.list();

        return ocorrencias;
      }

      case "autor": {
        const ocorrencias = await this.ocorrencias.listByCriadoPor(escopo.usuarioId);

        return bimestre
          ? ocorrencias.filter((ocorrencia) => ocorrencia.bimestre === bimestre)
          : ocorrencias;
      }

      default:
        return [];
    }
  }

  async get(id: string, actor: AuthenticatedUser): Promise<Ocorrencia> {
    const ocorrencia = await this.ocorrencias.findById(id);
    if (!ocorrencia) {
      throw notFound("Ocorrencia nao encontrada.");
    }
    const escopo = escopoDeOcorrencias(actor);
    if (escopo.tipo === "nenhum") {
      throw forbidden("Papel sem permissao de leitura de ocorrencias.");
    }
    if (escopo.tipo === "autor" && ocorrencia.criadoPorId !== escopo.usuarioId) {
      throw forbidden("Voce consulta apenas as ocorrencias que registrou.");
    }
    return ocorrencia;
  }

  // Para a tela: as ocorrencias que quem pede registrou e que outra pessoa precisa tratar.
  async marcarImpedimentos(ocorrencias: Ocorrencia[], actor: AuthenticatedUser): Promise<Array<Ocorrencia & { autorImpedido?: boolean }>> {
    const temPropria = ocorrencias.some((ocorrencia) => ocorrencia.criadoPorId === actor.id);
    if (!temPropria || !outraContaPodeTratar(await this.users.list(), actor)) return ocorrencias;
    return ocorrencias.map((ocorrencia) => (ocorrencia.criadoPorId === actor.id ? { ...ocorrencia, autorImpedido: true } : ocorrencia));
  }

  // Para a equipe repassar ao responsavel (WhatsApp ou copiar): o link de ciencia e o contato.
  async ciencia(id: string, actor: AuthenticatedUser): Promise<{
    caminho: string | null;
    expiraEm: string;
    cienciaEm: string | null;
    responsavelNome: string;
    responsavelContato: string;
    responsavelEmail: string;
  }> {
    const ocorrencia = await this.get(id, actor);
    const aluno = await this.alunos.findById(ocorrencia.alunoId);
    const link = await this.ocorrencias.lerLinkCiencia(ocorrencia.id);
    return {
      caminho: this.caminhoDaCiencia(ocorrencia, link),
      expiraEm: expiracaoCiencia(ocorrencia.criadoEm, link).toISOString(),
      cienciaEm: ocorrencia.cienciaEm ?? null,
      responsavelNome: aluno?.responsavelNome ?? "",
      responsavelContato: aluno?.responsavelContato ?? "",
      responsavelEmail: aluno?.responsavelEmail ?? ""
    };
  }

  // Link novo: o anterior para de funcionar e o prazo recomeca.
  async renovarLinkCiencia(id: string, actor: AuthenticatedUser) {
    const ocorrencia = await this.get(id, actor);
    const agora = agoraIso();
    await this.ocorrencias.renovarLinkCiencia(ocorrencia.id, { nonce: randomBytes(12).toString("base64url"), geradoEm: agora });
    await this.audit.create({
      id: novoId(),
      usuarioId: actor.id,
      acao: "CIENCIA_LINK_RENOVADO",
      entidade: "ocorrencias",
      entidadeId: ocorrencia.id,
      metadata: {},
      criadoEm: agora
    });
    return this.ciencia(ocorrencia.id, actor);
  }

  private caminhoDaCiencia(ocorrencia: Ocorrencia, link: LinkCiencia): string | null {
    return this.segredoCiencia ? caminhoCiencia(ocorrencia.id, this.segredoCiencia, ocorrencia.criadoEm, link) : null;
  }

  async historico(id: string, actor: AuthenticatedUser): Promise<OcorrenciaHistorico[]> {
    await this.get(id, actor);
    return this.ocorrencias.listHistorico(id);
  }

  async notificacoesDaOcorrencia(id: string, actor: AuthenticatedUser): Promise<NotificacaoOcorrencia[]> {
    await this.get(id, actor);
    return this.notificacoes.listByOcorrencia(id);
  }

  async create(input: OcorrenciaCreateInput, actor: AuthenticatedUser): Promise<Ocorrencia> {
    const { alunoId, categoria, descricao, prioridade } = input;

    if (!alunoId || !categoria || !descricao) {
      throw badRequest("Ocorrencia exige aluno, categoria, prioridade e descricao.");
    }
    const avisoConfirmado = conferirTextos(descricao, input.testemunhas, input.confirmarModeracao);
    const moderacaoConfirmada = avisoConfirmado !== null;

    await this.garantirCategoria(categoria);
    const papelAluno = input.papelAluno ?? PapelAluno.NAO_INFORMADO;
    await this.garantirPapelDoAluno(categoria, papelAluno);

    const aluno = await this.alunos.findById(alunoId);
    if (!aluno || !aluno.ativo) {
      throw badRequest("Ocorrencia deve estar vinculada a aluno valido.");
    }

    const turma = await this.turmas.findById(aluno.turmaId);
    if (!turma) {
      throw badRequest("Turma do aluno nao encontrada.");
    }

    const duplicate = await this.ocorrencias.findDuplicate({
      alunoId,
      categoria,
      descricao,
      criadoPorId: actor.id,
      desde: new Date(Date.now() - 5 * 60 * 1000)
    });
    if (duplicate) {
      throw conflict("Ocorrencia duplicada detectada em janela curta.");
    }

    const now = agoraIso();
    const ocorrencia: Ocorrencia = {
      id: novoId(),
      alunoId,
      categoria,
      prioridade,
      descricao,
      local: input.local ?? "",
      testemunhas: input.testemunhas ?? "",
      papelAluno,
      bimestre: input.bimestre,
      status: StatusOcorrencia.REGISTRADA,
      criadoPorId: actor.id,
      criadoEm: now,
      atualizadoEm: now
    };
    const historico: OcorrenciaHistorico = {
      id: novoId(),
      ocorrenciaId: ocorrencia.id,
      status: StatusOcorrencia.REGISTRADA,
      acao: "Ocorrencia registrada",
      observacao: null,
      usuarioId: actor.id,
      criadoEm: now
    };

    await this.ocorrencias.create(ocorrencia, historico);

    const destinatarios: DestinatarioNotificacao[] =
      turma.tipoEnsino === TipoEnsino.TECNICO
        ? ["PAET", "COORDENACAO", "DIRECAO", "RESPONSAVEL"]
        : ["COORDENACAO", "DIRECAO", "RESPONSAVEL"];
    const resultados = await this.enviarEncaminhamentos(ocorrencia, aluno, destinatarios);

    await this.notificacoes.createMany(
      resultados.map(([destinatario, resultado]) => ({
        id: novoId(),
        ocorrenciaId: ocorrencia.id,
        destinatario,
        resultado,
        criadoEm: now
      }))
    );
    await this.audit.create({
      id: novoId(),
      usuarioId: actor.id,
      acao: "OCORRENCIA_CRIADA",
      entidade: "ocorrencias",
      entidadeId: ocorrencia.id,
      metadata: { alunoId, ...(moderacaoConfirmada && { moderacaoConfirmada }) },
      criadoEm: now
    });
    await this.registrarModeracao(avisoConfirmado, ocorrencia.id, actor.id, now);

    return ocorrencia;
  }

  // E-mail de encaminhamento para equipe e responsavel. Falha de envio nunca desfaz o
  // registro: fica gravada so como resultado da notificacao. Cada pessoa recebe um
  // e-mail separado, para ninguem ver o endereco dos outros.
  private async enviarEncaminhamentos(
    ocorrencia: Ocorrencia,
    aluno: Aluno,
    destinatarios: DestinatarioNotificacao[]
  ): Promise<Array<[DestinatarioNotificacao, ResultadoNotificacao]>> {
    const enviar = this.enviarEmail;
    const usuarios = enviar ? await this.users.list() : [];
    const emailsDe = (papeis: readonly PapelUsuario[]) => usuarios.filter((u) => u.ativo && papeis.includes(u.papel)).map((u) => u.email);
    const data = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(
      new Date(ocorrencia.criadoEm)
    );
    const base = this.appUrl?.replace(/\/$/, "");
    const link = base ? `\n\nAbrir no POLAR: ${base}/ocorrencias/${ocorrencia.id}` : "";
    const caminho = this.caminhoDaCiencia(ocorrencia, { nonce: "", geradoEm: null });
    const linkCiencia = base && caminho ? `\n\nConfirme que recebeu este aviso: ${base}${caminho}` : "";
    const aviso = this.configuracoes ? await lerAvisoResponsavel(this.configuracoes) : AVISO_PADRAO;
    // Abaixo da prioridade definida pela escola o responsavel nao recebe e-mail.
    const avisarResponsavel = ORDEM_PRIORIDADE[ocorrencia.prioridade] >= ORDEM_PRIORIDADE[aviso.prioridadeMinima];
    const categoriaNoAviso = aviso.mostrarCategoria ? ` (categoria: ${ocorrencia.categoria})` : "";
    const paraEquipe = {
      // Sem o nome do aluno no assunto, que aparece em previa de notificacao.
      assunto: "Nova ocorrência registrada",
      texto:
        `Uma ocorrência foi registrada no POLAR.\n\nAluno: ${aluno.nome}\nData: ${data}\n` +
        `Categoria: ${ocorrencia.categoria}\nPrioridade: ${ocorrencia.prioridade}${link}`
    };
    const mensagens: Record<DestinatarioNotificacao, { para: string[]; assunto: string; texto: string }> = {
      COORDENACAO: { para: emailsDe(PAPEIS_COORDENACAO), ...paraEquipe },
      DIRECAO: { para: emailsDe(PAPEIS_DIRECAO), ...paraEquipe },
      // O PAET nao tem conta no sistema: o encaminhamento fica so registrado.
      PAET: { para: [], ...paraEquipe },
      RESPONSAVEL: {
        para: avisarResponsavel && aluno.responsavelEmail ? [aluno.responsavelEmail] : [],
        assunto: "Ocorrência escolar registrada",
        texto:
          `Olá${aluno.responsavelNome ? `, ${aluno.responsavelNome}` : ""}.\n\n` +
          `A escola registrou uma ocorrência envolvendo ${aluno.nome} em ${data}${categoriaNoAviso}.\n` +
          `Para mais detalhes, procure a coordenação da escola.${linkCiencia}\n\nEste é um aviso automático; não responda este e-mail.`
      }
    };

    return Promise.all(
      destinatarios.map(async (destinatario): Promise<[DestinatarioNotificacao, ResultadoNotificacao]> => {
        const { para, assunto, texto } = mensagens[destinatario];
        if (!enviar || para.length === 0) return [destinatario, "NAO_ENVIADO"];
        const envios = await Promise.allSettled(para.map((email) => enviar({ para: email, assunto, texto })));
        const falhas = envios.filter((envio): envio is PromiseRejectedResult => envio.status === "rejected");
        for (const falha of falhas) {
          console.error(`Falha ao enviar e-mail (${destinatario}) da ocorrencia ${ocorrencia.id}:`, semEmails(String(falha.reason)));
        }
        return [destinatario, falhas.length === 0 ? "ENVIADO" : "FALHOU"];
      })
    );
  }

  // Acao propria, para a consulta por acao achar: guarda os termos e os tipos de dado, nunca o texto.
  private async registrarModeracao(
    aviso: AvisoConfirmado | null,
    ocorrenciaId: string,
    usuarioId: string,
    criadoEm: string
  ): Promise<void> {
    if (!aviso) return;
    await this.audit.create({
      id: novoId(),
      usuarioId,
      acao: "MODERACAO_CONFIRMADA",
      entidade: "ocorrencias",
      entidadeId: ocorrenciaId,
      metadata: { ...aviso },
      criadoEm
    });
  }

  private async garantirCategoria(nome: string): Promise<void> {
    const ativas = await this.categorias.listAtivas();
    if (!ativas.some((categoria) => categoria.nome === nome)) {
      throw new AppError("Escolha uma categoria da lista.", 400, "VALIDATION_ERROR");
    }
  }

  // Nas categorias marcadas pela escola (discriminacao, de inicio) o papel do aluno e obrigatorio.
  private async garantirPapelDoAluno(nome: string, papel: PapelAluno = PapelAluno.NAO_INFORMADO): Promise<void> {
    if (papel !== PapelAluno.NAO_INFORMADO) return;
    const categorias = await this.categorias.listTodas();
    if (categorias.some((categoria) => categoria.nome === nome && categoria.exigePapelAluno)) {
      throw new AppError("Informe se o aluno foi autor, vitima ou envolvido.", 400, "VALIDATION_ERROR");
    }
  }

  // Regra de edicao: somente o autor, somente enquanto REGISTRADA, e toda
  // edicao gera registro de historico (rastreabilidade completa).
  async update(id: string, input: OcorrenciaUpdateInput, actor: AuthenticatedUser): Promise<Ocorrencia> {
    const current = await this.get(id, actor);

    if (current.criadoPorId !== actor.id) {
      throw forbidden("Apenas o autor da ocorrencia pode edita-la.");
    }
    garantirEditavel(current);

    // Sem campo algum nao ha edicao: evita poluir o historico com registro vazio.
    const { confirmarModeracao, ...campos } = input;
    const temAlteracao = Object.values(campos).some((valor) => valor !== undefined);
    if (!temAlteracao) {
      throw badRequest("Informe pelo menos um campo para editar.");
    }

    // Manter a categoria que a ocorrencia ja tem vale, mesmo que ela tenha saido da lista.
    if (input.categoria !== undefined && input.categoria !== current.categoria) {
      await this.garantirCategoria(input.categoria);
    }
    await this.garantirPapelDoAluno(input.categoria ?? current.categoria, input.papelAluno ?? current.papelAluno);

    const avisoConfirmado = conferirTextos(input.descricao, input.testemunhas, confirmarModeracao);
    const moderacaoConfirmada = avisoConfirmado !== null;
    const now = agoraIso();
    const updated = await this.ocorrencias.updateWithHistorico(
      id,
      (ocorrencia) => {
        garantirEditavel(ocorrencia);
        return {
          ...ocorrencia,
          categoria: input.categoria ?? ocorrencia.categoria,
          prioridade: input.prioridade ?? ocorrencia.prioridade,
          descricao: input.descricao ?? ocorrencia.descricao,
          local: input.local ?? ocorrencia.local ?? "",
          testemunhas: input.testemunhas ?? ocorrencia.testemunhas ?? "",
          papelAluno: input.papelAluno ?? ocorrencia.papelAluno ?? PapelAluno.NAO_INFORMADO,
          atualizadoEm: now
        };
      },
      (anterior) => ({
        id: novoId(),
        ocorrenciaId: id,
        status: anterior.status,
        acao: "Ocorrencia editada pelo autor",
        observacao: null,
        usuarioId: actor.id,
        criadoEm: now
      })
    );

    if (!updated) {
      throw notFound("Ocorrencia nao encontrada.");
    }

    await this.audit.create({
      id: novoId(),
      usuarioId: actor.id,
      acao: "OCORRENCIA_ATUALIZADA",
      entidade: "ocorrencias",
      entidadeId: updated.id,
      metadata: moderacaoConfirmada ? { moderacaoConfirmada } : {},
      criadoEm: now
    });
    await this.registrarModeracao(avisoConfirmado, id, actor.id, now);

    return updated;
  }

  async updateStatus(
    id: string,
    status: StatusOcorrencia,
    actor: AuthenticatedUser,
    observacao?: string
  ): Promise<Ocorrencia> {
    const current = await this.get(id, actor);
    garantirTransicao(current, status);

    const daCoordenacao = PAPEIS_COORDENACAO.includes(actor.papel);
    const daDirecao = PAPEIS_DIRECAO.includes(actor.papel);
    if (ehDevolucao(current, status)) {
      if (!daDirecao) {
        throw forbidden("Apenas diretor pode devolver ocorrencia para a coordenacao.");
      }
      if (!observacao?.trim()) {
        throw badRequest("Informe o motivo da devolucao na observacao.");
      }
    } else if (status === StatusOcorrencia.EM_ANALISE && !daCoordenacao) {
      throw forbidden("Apenas coordenador pode colocar ocorrencia em analise.");
    }
    if (status === StatusOcorrencia.RESOLVIDA && !daCoordenacao) {
      throw forbidden("Apenas coordenador pode resolver ocorrencia.");
    }
    if (status === StatusOcorrencia.ENCERRADA && !daDirecao) {
      throw forbidden("Apenas diretor pode encerrar ocorrencia.");
    }
    const propria = current.criadoPorId === actor.id;
    if (propria && outraContaPodeTratar(await this.users.list(), actor)) {
      throw forbidden("Voce registrou esta ocorrencia: outra pessoa da mesma funcao precisa trata-la.");
    }

    const now = agoraIso();
    let statusAnterior = current.status;
    const updated = await this.ocorrencias.updateWithHistorico(
      id,
      (ocorrencia) => {
        garantirTransicao(ocorrencia, status);
        statusAnterior = ocorrencia.status;
        return {
          ...ocorrencia,
          status,
          atualizadoEm: now
        };
      },
      (anterior) => ({
        id: novoId(),
        ocorrenciaId: id,
        status,
        acao: `Status alterado de ${anterior.status} para ${status}${propria ? " (por quem registrou)" : ""}`,
        observacao: observacao?.trim() ? observacao.trim() : null,
        usuarioId: actor.id,
        criadoEm: now
      })
    );

    if (!updated) {
      throw notFound("Ocorrencia nao encontrada.");
    }

    await this.audit.create({
      id: novoId(),
      usuarioId: actor.id,
      acao: "OCORRENCIA_STATUS_ALTERADO",
      entidade: "ocorrencias",
      entidadeId: id,
      metadata: { de: statusAnterior, para: status },
      criadoEm: now
    });

    return updated;
  }
}
