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
} from "../../shared/domain.js";
import type { AlunoRepository } from "../../shared/database/repositories/aluno.repository.js";
import type { TurmaRepository } from "../../shared/database/repositories/turma.repository.js";
import type { OcorrenciaRepository } from "../../shared/database/repositories/ocorrencia.repository.js";
import type { NotificacaoOcorrenciaRepository } from "../../shared/database/repositories/notificacao-ocorrencia.repository.js";
import type { AuditRepository } from "../../shared/database/repositories/audit.repository.js";
import type { UserRepository } from "../../shared/database/repositories/user.repository.js";
import type { CategoriaRepository } from "../../shared/database/repositories/categoria.repository.js";
import type { EnviarEmail } from "../../shared/email.js";
import { caminhoCiencia, LINK_DO_REGISTRO, expiracaoCiencia, type LinkCiencia } from "../../shared/ciencia.js";
import { AVISO_PADRAO, lerAvisoResponsavel } from "../../shared/escola.js";
import type { ConfiguracaoRepository } from "../../shared/database/repositories/configuracao.repository.js";
import { randomBytes } from "node:crypto";
import { detectarDadosIdentificaveis } from "./moderacao/dados-identificaveis.js";
import { agoraIso, novoId } from "../../shared/utils/ids.js";
import { semEmails } from "../../shared/utils/logs.js";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { analisarDescricao, sugerirRedacao } from "./moderacao/moderacao-descricao.js";
import { outraContaPodeTratar } from "./quem-trata.js";
import { enviarEmFila, juntarResultados } from "./envio-de-avisos.js";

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

export interface EnvolvidoInput {
  alunoId: string;
  papel: PapelAluno;
}

// Um aluno da ocorrencia com o cadastro, para os avisos.
interface AlunoNoFato {
  aluno: Aluno;
  papel: PapelAluno;
  tecnico: boolean;
}

const PAPEL_NO_AVISO: Record<PapelAluno, string> = {
  NAO_INFORMADO: "papel não informado",
  AUTOR: "autor",
  VITIMA: "vítima",
  ENVOLVIDO: "envolvido"
};

export const ACAO_RETIFICACAO = "Retificacao do registro";

export interface OcorrenciaCreateInput {
  alunoId?: string | undefined;
  envolvidos?: EnvolvidoInput[] | undefined;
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
  envolvidos?: EnvolvidoInput[] | undefined;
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

  // Para a equipe repassar a cada responsavel (WhatsApp ou copiar): o link de ciencia e o contato.
  // Os campos soltos sao os do aluno pedido (sem pedir, o primeiro); `responsaveis` traz todos.
  async ciencia(id: string, actor: AuthenticatedUser, alunoId?: string) {
    const ocorrencia = await this.get(id, actor);
    const links = await this.ocorrencias.lerLinksCiencia(ocorrencia.id);
    const responsaveis = await Promise.all(
      ocorrencia.envolvidos.map(async (envolvido) => {
        const aluno = await this.alunos.findById(envolvido.alunoId);
        const link = links.get(envolvido.alunoId) ?? LINK_DO_REGISTRO;
        return {
          alunoId: envolvido.alunoId,
          aluno: aluno?.nome ?? "",
          caminho: this.caminhoDaCiencia(ocorrencia, envolvido.alunoId, link),
          expiraEm: expiracaoCiencia(ocorrencia.criadoEm, link).toISOString(),
          cienciaEm: envolvido.cienciaEm ?? null,
          responsavelNome: aluno?.responsavelNome ?? "",
          responsavelContato: aluno?.responsavelContato ?? "",
          responsavelEmail: aluno?.responsavelEmail ?? ""
        };
      })
    );
    const pedido = alunoId ? responsaveis.find((r) => r.alunoId === alunoId) : responsaveis[0];
    if (!pedido) throw notFound("Este aluno nao esta na ocorrencia.");
    return { ...pedido, responsaveis };
  }

  // Link novo para um responsavel: o anterior dele para de funcionar e o prazo recomeca.
  async renovarLinkCiencia(id: string, actor: AuthenticatedUser, alunoId?: string) {
    const ocorrencia = await this.get(id, actor);
    const escolhido = this.envolvidoDa(ocorrencia, alunoId);
    const agora = agoraIso();
    await this.ocorrencias.renovarLinkCiencia(ocorrencia.id, escolhido, {
      nonce: randomBytes(12).toString("base64url"),
      geradoEm: agora
    });
    await this.audit.create({
      id: novoId(),
      usuarioId: actor.id,
      acao: "CIENCIA_LINK_RENOVADO",
      entidade: "ocorrencias",
      entidadeId: ocorrencia.id,
      metadata: { alunoId: escolhido },
      criadoEm: agora
    });
    return this.ciencia(ocorrencia.id, actor, escolhido);
  }

  // O aluno informado, se estiver na ocorrencia; sem informar, o primeiro.
  envolvidoDa(ocorrencia: Ocorrencia, alunoId?: string): string {
    if (!alunoId) return ocorrencia.alunoId;
    if (!ocorrencia.envolvidos.some((e) => e.alunoId === alunoId)) throw notFound("Este aluno nao esta na ocorrencia.");
    return alunoId;
  }

  private caminhoDaCiencia(ocorrencia: Ocorrencia, alunoId: string, link: LinkCiencia): string | null {
    return this.segredoCiencia ? caminhoCiencia(ocorrencia.id, alunoId, this.segredoCiencia, ocorrencia.criadoEm, link) : null;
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
    const { categoria, descricao, prioridade } = input;
    const lista: EnvolvidoInput[] =
      input.envolvidos ??
      (input.alunoId ? [{ alunoId: input.alunoId, papel: input.papelAluno ?? PapelAluno.NAO_INFORMADO }] : []);

    if (!lista.length || !categoria || !descricao) {
      throw badRequest("Ocorrencia exige aluno, categoria, prioridade e descricao.");
    }
    const avisoConfirmado = conferirTextos(descricao, input.testemunhas, input.confirmarModeracao);
    const moderacaoConfirmada = avisoConfirmado !== null;

    await this.garantirCategoria(categoria);
    await this.garantirPapeis(categoria, lista);
    const alunosNoFato = await this.carregarAlunos(lista);
    const alunoIds = lista.map((e) => e.alunoId);

    const duplicate = await this.ocorrencias.findDuplicate({
      alunoIds,
      categoria,
      descricao,
      criadoPorId: actor.id,
      desde: new Date(Date.now() - 5 * 60 * 1000)
    });
    if (duplicate) {
      throw conflict("Ocorrencia duplicada detectada em janela curta.");
    }

    const now = agoraIso();
    const nova: Ocorrencia = {
      id: novoId(),
      alunoId: alunoIds[0]!,
      envolvidos: lista.map(({ alunoId, papel }) => ({ alunoId, papel })),
      categoria,
      prioridade,
      descricao,
      local: input.local ?? "",
      testemunhas: input.testemunhas ?? "",
      bimestre: input.bimestre,
      status: StatusOcorrencia.REGISTRADA,
      criadoPorId: actor.id,
      criadoEm: now,
      atualizadoEm: now
    };
    const historico: OcorrenciaHistorico = {
      id: novoId(),
      ocorrenciaId: nova.id,
      status: StatusOcorrencia.REGISTRADA,
      acao: "Ocorrencia registrada",
      observacao: null,
      usuarioId: actor.id,
      criadoEm: now
    };

    const ocorrencia = await this.ocorrencias.create(nova, historico);

    await this.avisar(ocorrencia, alunosNoFato, { equipe: true, responsaveisDe: alunoIds }, now);
    await this.audit.create({
      id: novoId(),
      usuarioId: actor.id,
      acao: "OCORRENCIA_CRIADA",
      entidade: "ocorrencias",
      entidadeId: ocorrencia.id,
      metadata: {
        alunoId: alunoIds[0],
        ...(alunoIds.length > 1 && { alunoIds }),
        ...(moderacaoConfirmada && { moderacaoConfirmada })
      },
      criadoEm: now
    });
    await this.registrarModeracao(avisoConfirmado, ocorrencia.id, actor.id, now);

    return ocorrencia;
  }

  // Sem repeticao; com mais de um aluno, o papel de cada um e obrigatorio; com um so, apenas nas
  // categorias que a escola marcou.
  private async garantirPapeis(categoria: string, lista: EnvolvidoInput[]): Promise<void> {
    if (new Set(lista.map((e) => e.alunoId)).size !== lista.length) {
      throw new AppError("O mesmo aluno aparece mais de uma vez.", 400, "VALIDATION_ERROR");
    }
    if (!lista.some((e) => e.papel === PapelAluno.NAO_INFORMADO)) return;
    if (lista.length > 1) {
      throw new AppError(
        "Com mais de um aluno, informe o papel de cada um: autor, vitima ou envolvido.",
        400,
        "VALIDATION_ERROR"
      );
    }
    await this.garantirPapelDoAluno(categoria, lista[0]!.papel);
  }

  // Cadastro e tipo de ensino de cada aluno. So quem esta entrando precisa estar ativo.
  private async carregarAlunos(lista: EnvolvidoInput[], jaEstavam: ReadonlySet<string> = new Set()): Promise<AlunoNoFato[]> {
    const turmas = new Map((await this.turmas.list()).map((turma) => [turma.id, turma]));
    return Promise.all(
      lista.map(async ({ alunoId, papel }) => {
        const aluno = await this.alunos.findById(alunoId);
        const novo = !jaEstavam.has(alunoId);
        if (!aluno || (novo && !aluno.ativo)) {
          throw badRequest("Ocorrencia deve estar vinculada a aluno valido.");
        }
        const turma = turmas.get(aluno.turmaId);
        if (!turma && novo) {
          throw badRequest("Turma do aluno nao encontrada.");
        }
        return { aluno, papel, tecnico: turma?.tipoEnsino === TipoEnsino.TECNICO };
      })
    );
  }

  // E-mail de encaminhamento para a equipe e para cada responsavel. Falha de envio nunca desfaz o
  // registro: fica gravada so como resultado da notificacao. Cada pessoa recebe um e-mail
  // separado, para ninguem ver o endereco dos outros, e cada responsavel le so sobre o proprio aluno.
  private async avisar(
    ocorrencia: Ocorrencia,
    alunosNoFato: AlunoNoFato[],
    quem: { equipe: boolean; responsaveisDe: string[] },
    criadoEm: string
  ): Promise<void> {
    const enviar = this.enviarEmail;
    const usuarios = enviar && quem.equipe ? await this.users.list() : [];
    const emailsDe = (papeis: readonly PapelUsuario[]) => usuarios.filter((u) => u.ativo && papeis.includes(u.papel)).map((u) => u.email);
    const data = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(
      new Date(ocorrencia.criadoEm)
    );
    const base = this.appUrl?.replace(/\/$/, "");
    const link = base ? `\n\nAbrir no POLAR: ${base}/ocorrencias/${ocorrencia.id}` : "";
    const aviso = this.configuracoes ? await lerAvisoResponsavel(this.configuracoes) : AVISO_PADRAO;
    // Abaixo da prioridade definida pela escola o responsavel nao recebe e-mail.
    const avisarResponsavel = ORDEM_PRIORIDADE[ocorrencia.prioridade] >= ORDEM_PRIORIDADE[aviso.prioridadeMinima];
    const categoriaNoAviso = aviso.mostrarCategoria ? ` (categoria: ${ocorrencia.categoria})` : "";
    const unico = alunosNoFato.length === 1 ? alunosNoFato[0]! : null;
    const quemEsta = unico
      ? `Aluno: ${unico.aluno.nome}`
      : `Alunos envolvidos:\n${alunosNoFato.map((a) => `- ${a.aluno.nome} (${PAPEL_NO_AVISO[a.papel]})`).join("\n")}`;
    const paraEquipe = {
      // Sem o nome do aluno no assunto, que aparece em previa de notificacao.
      assunto: "Nova ocorrência registrada",
      texto:
        `Uma ocorrência foi registrada no POLAR.\n\n${quemEsta}\nData: ${data}\n` +
        `Categoria: ${ocorrencia.categoria}\nPrioridade: ${ocorrencia.prioridade}${link}`
    };

    interface Encaminhamento {
      destinatario: DestinatarioNotificacao;
      alunoId: string | null;
      mensagens: Array<{ para: string; assunto: string; texto: string }>;
    }
    const paraCadaUm = (emails: string[]) => emails.map((para) => ({ para, ...paraEquipe }));
    const encaminhamentos: Encaminhamento[] = [];
    if (quem.equipe) {
      // O PAET nao tem conta no sistema: o encaminhamento fica so registrado.
      if (alunosNoFato.some((a) => a.tecnico)) encaminhamentos.push({ destinatario: "PAET", alunoId: null, mensagens: [] });
      encaminhamentos.push(
        { destinatario: "COORDENACAO", alunoId: null, mensagens: paraCadaUm(emailsDe(PAPEIS_COORDENACAO)) },
        { destinatario: "DIRECAO", alunoId: null, mensagens: paraCadaUm(emailsDe(PAPEIS_DIRECAO)) }
      );
    }

    const links = await this.ocorrencias.lerLinksCiencia(ocorrencia.id);
    for (const { aluno } of alunosNoFato) {
      if (!quem.responsaveisDe.includes(aluno.id)) continue;
      const caminho = this.caminhoDaCiencia(ocorrencia, aluno.id, links.get(aluno.id) ?? LINK_DO_REGISTRO);
      const linkCiencia = base && caminho ? `\n\nConfirme que recebeu este aviso: ${base}${caminho}` : "";
      encaminhamentos.push({
        destinatario: "RESPONSAVEL",
        alunoId: aluno.id,
        mensagens:
          avisarResponsavel && aluno.responsavelEmail
            ? [
                {
                  para: aluno.responsavelEmail,
                  assunto: "Ocorrência escolar registrada",
                  texto:
                    `Olá${aluno.responsavelNome ? `, ${aluno.responsavelNome}` : ""}.\n\n` +
                    `A escola registrou uma ocorrência envolvendo ${aluno.nome} em ${data}${categoriaNoAviso}.\n` +
                    `Para mais detalhes, procure a coordenação da escola.${linkCiencia}\n\nEste é um aviso automático; não responda este e-mail.`
                }
              ]
            : []
      });
    }

    const mensagens = enviar ? encaminhamentos.flatMap((e) => e.mensagens) : [];
    const resultados = await enviarEmFila(mensagens.map((mensagem) => () => enviar!(mensagem)));
    for (const { erro } of resultados) {
      if (erro) console.error(`Falha ao enviar e-mail da ocorrencia ${ocorrencia.id}:`, semEmails(String(erro)));
    }
    let proximo = 0;
    await this.notificacoes.createMany(
      encaminhamentos.map((encaminhamento) => {
        const dele = enviar ? resultados.slice(proximo, (proximo += encaminhamento.mensagens.length)) : [];
        return {
          id: novoId(),
          ocorrenciaId: ocorrencia.id,
          destinatario: encaminhamento.destinatario,
          resultado: juntarResultados(dele.map((r) => r.resultado)),
          alunoId: encaminhamento.alunoId,
          criadoEm
        };
      })
    );
  }

  // Correcao do relato depois que a ocorrencia saiu de Registrada: o texto original fica, e a
  // coordenacao ou a direcao anota a retificacao no historico, sem mudar o status.
  async retificar(id: string, texto: string, actor: AuthenticatedUser): Promise<OcorrenciaHistorico> {
    if (!PAPEIS_COORDENACAO.includes(actor.papel) && !PAPEIS_DIRECAO.includes(actor.papel)) {
      throw forbidden("Apenas a coordenacao e a direcao retificam ocorrencias.");
    }
    const ocorrencia = await this.get(id, actor);
    if (ocorrencia.status === StatusOcorrencia.REGISTRADA) {
      throw conflict("Enquanto estiver registrada, quem registrou edita a ocorrencia.");
    }
    const agora = agoraIso();
    const historico = await this.ocorrencias.createHistorico({
      id: novoId(),
      ocorrenciaId: id,
      status: ocorrencia.status,
      acao: ACAO_RETIFICACAO,
      observacao: texto,
      usuarioId: actor.id,
      criadoEm: agora
    });
    await this.audit.create({
      id: novoId(),
      usuarioId: actor.id,
      acao: "OCORRENCIA_RETIFICADA",
      entidade: "ocorrencias",
      entidadeId: id,
      metadata: {},
      criadoEm: agora
    });
    return historico;
  }

  // Texto para colar na Plataforma Conviva (registro oficial da rede). Sem nomes; o relato so entra
  // se a pessoa pedir. Quem copia fica na auditoria.
  async resumoParaConviva(id: string, comRelato: boolean, actor: AuthenticatedUser): Promise<string> {
    if (escopoDeOcorrencias(actor).tipo !== "global") {
      throw forbidden("Apenas coordenacao, direcao e administracao copiam o resumo.");
    }
    const ocorrencia = await this.get(id, actor);
    const quantos = new Map<PapelAluno, number>();
    for (const { papel } of ocorrencia.envolvidos) quantos.set(papel, (quantos.get(papel) ?? 0) + 1);
    const data = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(ocorrencia.criadoEm));
    const linhas = [
      `Categoria: ${ocorrencia.categoria}`,
      `Data do registro: ${data}`,
      `Bimestre: ${ocorrencia.bimestre}º`,
      `Alunos envolvidos: ${ocorrencia.envolvidos.length} (${[...quantos].map(([papel, total]) => `${PAPEL_NO_AVISO[papel]}: ${total}`).join("; ")})`,
      ...(comRelato ? [`Relato: ${ocorrencia.descricao}`] : [])
    ];
    await this.audit.create({
      id: novoId(),
      usuarioId: actor.id,
      acao: "RESUMO_CONVIVA_COPIADO",
      entidade: "ocorrencias",
      entidadeId: id,
      metadata: { comRelato },
      criadoEm: agoraIso()
    });
    return linhas.join("\n");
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
    if (input.papelAluno !== undefined && !input.envolvidos && current.envolvidos.length > 1) {
      throw badRequest("Com mais de um aluno, informe o papel de cada um em envolvidos.");
    }
    // A lista que vai ficar: a informada, ou a atual (com o papel novo, quando ha um aluno so).
    const listaFinal = (atual: Ocorrencia): EnvolvidoInput[] =>
      input.envolvidos ??
      atual.envolvidos.map(({ alunoId, papel }) => ({ alunoId, papel: input.papelAluno ?? papel }));
    const anteriores = new Set(current.envolvidos.map((e) => e.alunoId));
    await this.garantirPapeis(input.categoria ?? current.categoria, listaFinal(current));
    const alunosNoFato = input.envolvidos ? await this.carregarAlunos(input.envolvidos, anteriores) : [];
    const incluidos = alunosNoFato.map((a) => a.aluno.id).filter((alunoId) => !anteriores.has(alunoId));
    const retirados = input.envolvidos
      ? [...anteriores].filter((alunoId) => !input.envolvidos!.some((e) => e.alunoId === alunoId))
      : [];
    const resumoDaLista = (lista: EnvolvidoInput[]) => lista.map((e) => `${e.alunoId}:${e.papel}`).sort().join();
    const mudouAlunos = resumoDaLista(listaFinal(current)) !== resumoDaLista(current.envolvidos);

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
          envolvidos: listaFinal(ocorrencia),
          atualizadoEm: now
        };
      },
      (anterior) => ({
        id: novoId(),
        ocorrenciaId: id,
        status: anterior.status,
        acao: `Ocorrencia editada pelo autor${mudouAlunos ? " (alunos envolvidos alterados)" : ""}`,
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
      metadata: {
        ...(moderacaoConfirmada && { moderacaoConfirmada }),
        ...(incluidos.length && { alunosIncluidos: incluidos }),
        ...(retirados.length && { alunosRetirados: retirados })
      },
      criadoEm: now
    });
    await this.registrarModeracao(avisoConfirmado, id, actor.id, now);
    // Quem entrou depois do registro: o responsavel e avisado agora.
    if (incluidos.length) {
      await this.avisar(updated, alunosNoFato, { equipe: false, responsaveisDe: incluidos }, now);
    }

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
