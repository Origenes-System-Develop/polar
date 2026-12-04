// A API da demonstracao: responde no navegador os mesmos caminhos da API real, com as mesmas
// regras do fluxo. Caminho desconhecido vira erro; nunca segue para o servidor.
import { ApiError, USER_KEY } from "../../services/api";
import type { Aluno, Ocorrencia, PapelAluno, StatusOcorrencia, Turma } from "../../services/domain";
import type { AuthUser } from "../auth/auth.types";
import { agora, estadoInicial, lerEstado, limparDemo, nomeDoUsuario, novoId, salvarEstado, type EstadoDemo } from "./dados";
import { DEMO_SENHA, ehPerfilDemo, usuarioDemo } from "./sessao";

type Corpo = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const PROXIMO: Partial<Record<StatusOcorrencia, StatusOcorrencia>> = {
  REGISTRADA: "EM_ANALISE",
  EM_ANALISE: "RESOLVIDA",
  RESOLVIDA: "ENCERRADA"
};

const PAPEL_TEXTO: Record<PapelAluno, string> = {
  NAO_INFORMADO: "papel não informado",
  AUTOR: "autor",
  VITIMA: "vítima",
  ENVOLVIDO: "envolvido"
};

const recusar = (mensagem: string, status = 400): never => {
  throw new ApiError(mensagem, status, "DEMO");
};

function quemEsta(): AuthUser {
  const salvo = localStorage.getItem(USER_KEY);
  return salvo ? (JSON.parse(salvo) as AuthUser) : usuarioDemo("PROFESSOR");
}

const contar = <T,>(itens: T[], chave: (item: T) => string): Record<string, number> =>
  itens.reduce<Record<string, number>>((total, item) => ({ ...total, [chave(item)]: (total[chave(item)] ?? 0) + 1 }), {});

function anotar(estado: EstadoDemo, user: AuthUser, acao: string, entidade: string, entidadeId: string | null) {
  estado.auditoria.push({
    id: novoId(),
    usuarioId: user.id,
    usuarioNome: user.nome,
    acao,
    entidade,
    entidadeId,
    metadata: {},
    criadoEm: agora()
  });
}

const noEscopo = (estado: EstadoDemo, user: AuthUser) =>
  user.papel === "PROFESSOR" ? estado.ocorrencias.filter((o) => o.criadoPorId === user.id) : estado.ocorrencias;

function ocorrenciaDe(estado: EstadoDemo, user: AuthUser, id: string): Ocorrencia {
  const achada = estado.ocorrencias.find((o) => o.id === id) ?? recusar("Ocorrência não encontrada.", 404);
  if (user.papel === "PROFESSOR" && achada.criadoPorId !== user.id) recusar("Você consulta apenas as ocorrências que registrou.", 403);
  return achada;
}

function historiar(estado: EstadoDemo, user: AuthUser, ocorrencia: Ocorrencia, acao: string, observacao: string | null = null) {
  estado.historico.push({
    id: novoId(),
    ocorrenciaId: ocorrencia.id,
    status: ocorrencia.status,
    acao,
    observacao,
    usuarioId: user.id,
    usuarioNome: user.nome,
    criadoEm: agora()
  });
}

function mudarStatus(estado: EstadoDemo, user: AuthUser, ocorrencia: Ocorrencia, status: StatusOcorrencia, observacao?: string) {
  const devolucao = ocorrencia.status === "RESOLVIDA" && status === "EM_ANALISE";
  if (ocorrencia.status === "ENCERRADA") recusar("Ocorrência encerrada não pode ser alterada.", 409);
  if (PROXIMO[ocorrencia.status] !== status && !devolucao) recusar("Status não pode pular etapas.", 409);
  const daDirecao = devolucao || status === "ENCERRADA";
  if (user.papel !== (daDirecao ? "DIRETOR" : "COORDENADOR")) recusar("Seu perfil não pode fazer essa mudança.", 400);
  if (devolucao && !observacao?.trim()) recusar("Informe o motivo da devolução na observação.");
  const anterior = ocorrencia.status;
  ocorrencia.status = status;
  ocorrencia.atualizadoEm = agora();
  historiar(estado, user, ocorrencia, `Status alterado de ${anterior} para ${status}`, observacao?.trim() || null);
  anotar(estado, user, "OCORRENCIA_STATUS_ALTERADO", "ocorrencias", ocorrencia.id);
}

function registrar(estado: EstadoDemo, user: AuthUser, corpo: Corpo): Ocorrencia {
  if (!corpo.envolvidos?.length || !corpo.categoria || !corpo.descricao) recusar("Preencha aluno, categoria e descrição.");
  const quando = agora();
  const nova: Ocorrencia = {
    id: novoId(),
    alunoId: corpo.envolvidos[0].alunoId,
    envolvidos: corpo.envolvidos,
    categoria: corpo.categoria,
    prioridade: corpo.prioridade,
    bimestre: Number(corpo.bimestre),
    descricao: corpo.descricao,
    local: corpo.local ?? "",
    testemunhas: corpo.testemunhas ?? "",
    status: "REGISTRADA",
    criadoPorId: user.id,
    criadoEm: quando,
    atualizadoEm: quando
  };
  estado.ocorrencias.unshift(nova);
  estado.criada = nova.id;
  historiar(estado, user, nova, "Ocorrencia registrada");
  anotar(estado, user, "OCORRENCIA_CRIADA", "ocorrencias", nova.id);
  const destinos = [
    { destinatario: "COORDENACAO" as const, alunoId: null },
    { destinatario: "DIRECAO" as const, alunoId: null },
    ...nova.envolvidos.map(({ alunoId }) => ({ destinatario: "RESPONSAVEL" as const, alunoId }))
  ];
  destinos.forEach((destino) =>
    estado.notificacoes.push({ id: novoId(), ocorrenciaId: nova.id, ...destino, resultado: "NAO_ENVIADO", criadoEm: quando })
  );
  return nova;
}

function ciencia(estado: EstadoDemo, ocorrencia: Ocorrencia) {
  const responsaveis = ocorrencia.envolvidos.map((envolvido) => {
    const aluno = estado.alunos.find((a) => a.id === envolvido.alunoId);
    return {
      alunoId: envolvido.alunoId,
      aluno: aluno?.nome ?? "Aluno",
      caminho: `/ciencia/${ocorrencia.id}/${envolvido.alunoId}`,
      expiraEm: new Date(Date.parse(ocorrencia.criadoEm) + 30 * 86_400_000).toISOString(),
      cienciaEm: envolvido.cienciaEm ?? null,
      responsavelNome: aluno?.responsavelNome ?? "",
      responsavelContato: aluno?.responsavelContato ?? "",
      responsavelEmail: aluno?.responsavelEmail ?? ""
    };
  });
  return { ...responsaveis[0]!, responsaveis };
}

function relatorio(estado: EstadoDemo, filtro: Corpo) {
  const alunos = new Map(estado.alunos.map((a) => [a.id, a]));
  const turmas = new Map(estado.turmas.map((t) => [t.id, t]));
  const turmaDe = (alunoId: string) => alunos.get(alunoId)?.turmaId ?? "";
  const dia = (iso: string) => iso.slice(0, 10);
  const ocorrencias = estado.ocorrencias.filter(
    (o) =>
      (!filtro.turmaId || o.envolvidos.some((e) => turmaDe(e.alunoId) === filtro.turmaId)) &&
      (!filtro.bimestre || o.bimestre === Number(filtro.bimestre)) &&
      (!filtro.dataInicio || dia(o.criadoEm) >= filtro.dataInicio) &&
      (!filtro.dataFim || dia(o.criadoEm) <= filtro.dataFim)
  );
  const linhas = ocorrencias.flatMap((o) =>
    o.envolvidos.map((e) => ({
      ...o,
      ...e,
      papelAluno: e.papel,
      aluno: alunos.get(e.alunoId)?.nome ?? "Aluno",
      turma: turmas.get(turmaDe(e.alunoId))?.nome ?? ""
    }))
  );
  const lista = (mapa: Record<string, number>) => Object.entries(mapa).sort(([a], [b]) => a.localeCompare(b));
  return {
    total: ocorrencias.length,
    byStatus: contar(ocorrencias, (o) => o.status),
    byPriority: contar(ocorrencias, (o) => o.prioridade),
    byCategory: contar(ocorrencias, (o) => o.categoria),
    byPapel: contar(linhas, (l) => l.papelAluno),
    byTurma: lista(contar(linhas, (l) => l.turma)).map(([nome, total]) => ({ nome, total })),
    byPeriodo: lista(contar(ocorrencias, (o) => o.criadoEm.slice(0, 7))).map(([periodo, total]) => ({ periodo, total })),
    ocorrencias: linhas
  };
}

// Uma linha por rota. Devolve undefined quando o caminho nao existe na demonstracao.
function rotear(estado: EstadoDemo, user: AuthUser, metodo: string, partes: string[], query: Corpo, corpo: Corpo): unknown {
  const [raiz, a, b, c] = partes;
  const rota = `${metodo} ${raiz}`;
  const data = (valor: unknown) => ({ data: valor });
  const achar = <T extends { id: string }>(lista: T[], id: string | undefined): T =>
    lista.find((item) => item.id === id) ?? recusar("Registro não encontrado.", 404);

  switch (rota) {
    case "GET turmas":
      return data(estado.turmas);
    case "POST turmas": {
      if (a === "copiar-ano") {
        const novas: Turma[] = corpo.turmas.map((t: Corpo) => ({ id: novoId(), nome: t.nome, anoLetivo: corpo.anoDestino, turno: t.turno, tipoEnsino: t.tipoEnsino ?? "REGULAR", ativa: true }));
        corpo.turmas.forEach((t: Corpo, i: number) =>
          estado.alunos.forEach((aluno) => {
            if (t.alunos.includes(aluno.id)) aluno.turmaId = novas[i]!.id;
          })
        );
        estado.turmas.push(...novas);
        return data(novas);
      }
      const turma = { ...(corpo as Turma), id: novoId(), ativa: true };
      estado.turmas.push(turma);
      anotar(estado, user, "TURMA_CRIADA", "turmas", turma.id);
      return data(turma);
    }
    case "PATCH turmas":
      anotar(estado, user, "TURMA_ATUALIZADA", "turmas", a!);
      return data(Object.assign(achar(estado.turmas, a), corpo));

    case "GET alunos": {
      if (!a) {
        return data(
          estado.alunos.map((aluno) => {
            const dele = estado.ocorrencias.filter((o) => o.envolvidos.some((e) => e.alunoId === aluno.id));
            return { ...aluno, totalOcorrencias: dele.length, temOcorrenciaGrave: dele.some((o) => o.prioridade === "ALTA" || o.prioridade === "URGENTE") };
          })
        );
      }
      const aluno = achar(estado.alunos, a);
      if (b === "historico-turmas") {
        const turma = estado.turmas.find((t) => t.id === aluno.turmaId);
        return data([{ id: `h${aluno.id}`, alunoId: aluno.id, turmaId: aluno.turmaId, anoLetivo: turma?.anoLetivo, criadoEm: aluno.criadoEm }]);
      }
      return data(aluno);
    }
    case "POST alunos": {
      if (a === "anonimizar-inativos") return data({ anonimizados: 0 });
      if (b === "consentimento") {
        achar(estado.alunos, a).consentimentoEm = agora();
        return null;
      }
      if (b === "anonimizar") {
        const aluno = achar(estado.alunos, a);
        Object.assign(aluno, { nome: "Aluno anonimizado", responsavelNome: "" });
        return data(aluno);
      }
      const novo = { ...(corpo as Aluno), id: novoId(), ativo: true, criadoEm: agora(), atualizadoEm: agora() };
      estado.alunos.push(novo);
      anotar(estado, user, "ALUNO_CRIADO", "alunos", novo.id);
      return data(novo);
    }
    case "PATCH alunos":
      anotar(estado, user, "ALUNO_ATUALIZADO", "alunos", a!);
      return data(Object.assign(achar(estado.alunos, a), corpo));
    case "DELETE alunos":
      if (b === "consentimento") achar(estado.alunos, a).consentimentoEm = null;
      return null;

    case "GET categorias":
      return data(a === "todas" ? estado.categorias : estado.categorias.filter((item) => item.ativa));
    case "POST categorias": {
      const nova = { id: novoId(), nome: String(corpo.nome), ativa: true, exigePapelAluno: false };
      estado.categorias.push(nova);
      return data(nova);
    }
    case "PATCH categorias":
      return data(Object.assign(achar(estado.categorias, a), corpo));

    case "GET ocorrencias": {
      if (!a) return data(noEscopo(estado, user));
      const ocorrencia = ocorrenciaDe(estado, user, a);
      if (b === "historico") return data(estado.historico.filter((h) => h.ocorrenciaId === a));
      if (b === "notificacoes") return data(estado.notificacoes.filter((n) => n.ocorrenciaId === a));
      if (b === "ciencia") return data(ciencia(estado, ocorrencia));
      return data(ocorrencia);
    }
    case "POST ocorrencias": {
      if (!a) return data(registrar(estado, user, corpo));
      const ocorrencia = ocorrenciaDe(estado, user, a);
      if (b === "ciencia") return c === "novo-link" ? data(ciencia(estado, ocorrencia)) : null;
      if (b === "retificacoes") {
        historiar(estado, user, ocorrencia, "Retificacao do registro", corpo.texto);
        anotar(estado, user, "OCORRENCIA_RETIFICADA", "ocorrencias", a);
        return null;
      }
      if (b === "resumo-conviva") {
        const papeis = Object.entries(contar(ocorrencia.envolvidos, (e) => PAPEL_TEXTO[e.papel])).map(([papel, total]) => `${papel}: ${total}`);
        const linhas = [
          `Categoria: ${ocorrencia.categoria}`,
          `Data do registro: ${new Date(ocorrencia.criadoEm).toLocaleDateString("pt-BR")}`,
          `Bimestre: ${ocorrencia.bimestre}º`,
          `Alunos envolvidos: ${ocorrencia.envolvidos.length} (${papeis.join("; ")})`,
          ...(corpo.comRelato ? [`Relato: ${ocorrencia.descricao}`] : [])
        ];
        anotar(estado, user, "RESUMO_CONVIVA_COPIADO", "ocorrencias", a);
        return data({ texto: linhas.join("\n") });
      }
      return undefined;
    }
    case "PATCH ocorrencias": {
      const ocorrencia = ocorrenciaDe(estado, user, a!);
      if (b === "status") {
        mudarStatus(estado, user, ocorrencia, corpo.status, corpo.observacao);
        return data(ocorrencia);
      }
      if (ocorrencia.criadoPorId !== user.id || ocorrencia.status !== "REGISTRADA") recusar("Só o autor edita, e só enquanto estiver registrada.", 409);
      Object.assign(ocorrencia, corpo, { atualizadoEm: agora() });
      historiar(estado, user, ocorrencia, "Ocorrencia editada pelo autor");
      anotar(estado, user, "OCORRENCIA_ATUALIZADA", "ocorrencias", ocorrencia.id);
      return data(ocorrencia);
    }

    case "GET dashboard": {
      const minhas = noEscopo(estado, user);
      if (a === "movimentacoes-recentes") {
        const ids = new Set(minhas.map((o) => o.id));
        return data(
          estado.historico
            .filter((h) => ids.has(h.ocorrenciaId))
            .sort((x, y) => y.criadoEm.localeCompare(x.criadoEm))
            .slice(0, 5)
        );
      }
      return data({
        totalOcorrencias: minhas.length,
        ocorrenciasPorStatus: contar(minhas, (o) => o.status),
        ocorrenciasPorPrioridade: contar(minhas, (o) => o.prioridade),
        ocorrenciasPorCategoria: contar(minhas, (o) => o.categoria),
        ocorrenciasImpedidasPorStatus: {}
      });
    }

    case "GET relatorios":
      return data(relatorio(estado, query));
    case "POST relatorios":
      anotar(estado, user, "RELATORIO_EXPORTADO", "relatorios", null);
      return corpo.completa ? data(relatorio(estado, corpo.filtros ?? {}).ocorrencias) : null;

    case "GET usuarios":
      return data(estado.usuarios);
    case "POST usuarios": {
      if (a === "encerrar-sessoes") return null;
      if (b === "redefinir-senha") return { senhaTemporaria: "Exemplo-1234" };
      const novo = { id: novoId(), nome: corpo.nome, email: corpo.email, papel: corpo.papel, ativo: true, precisaTrocarSenha: true };
      estado.usuarios.push(novo);
      anotar(estado, user, "USUARIO_CRIADO", "usuarios", novo.id);
      return { data: novo, senhaTemporaria: "Exemplo-1234" };
    }
    case "PATCH usuarios":
      anotar(estado, user, "USUARIO_ATUALIZADO", "usuarios", a!);
      return data(Object.assign(achar(estado.usuarios, a), corpo));

    case "GET escola":
      return data(estado.escola);
    case "PUT escola": {
      if (!a) {
        estado.escola.nome = corpo.nome;
        return data({ nome: corpo.nome });
      }
      const campos: Record<string, keyof EstadoDemo["escola"]> = {
        "cursos-tecnicos": "cursosTecnicos",
        "aviso-responsavel": "avisoResponsavel",
        privacidade: "privacidade",
        consentimento: "consentimento"
      };
      if (a === "prazo-auditoria") estado.escola.prazoAuditoriaAnos = corpo.anos;
      else if (a === "prazo-guarda") estado.escola.prazoGuardaAnos = corpo.anos;
      else if (campos[a]) Object.assign(estado.escola, { [campos[a]!]: corpo });
      else return undefined;
      return data(corpo);
    }

    case "GET auditoria": {
      const limite = Number(query.limite ?? 50);
      const pagina = Number(query.pagina ?? 1);
      const todos = estado.auditoria
        .filter((r) => (!query.usuarioId || r.usuarioId === query.usuarioId) && (!query.acao || r.acao === query.acao) && (!query.entidade || r.entidade === query.entidade))
        .sort((x, y) => y.criadoEm.localeCompare(x.criadoEm));
      return { data: todos.slice((pagina - 1) * limite, pagina * limite), total: todos.length, pagina, limite };
    }

    case "GET lgpd": {
      if (a === "incidentes") return data(estado.incidentes);
      if (a === "solicitacoes") return data(query.situacao ? estado.solicitacoes.filter((s) => s.situacao === query.situacao) : estado.solicitacoes);
      const aluno = achar(estado.alunos, b);
      return data({ aluno, ocorrencias: estado.ocorrencias.filter((o) => o.envolvidos.some((e) => e.alunoId === aluno.id)) });
    }
    case "POST lgpd": {
      if (a === "incidentes") {
        const incidente = { ...(corpo as EstadoDemo["incidentes"][number]), id: novoId() };
        estado.incidentes.unshift(incidente);
        return data(incidente);
      }
      const pedido = { ...(corpo as EstadoDemo["solicitacoes"][number]), id: novoId(), situacao: "ABERTA" as const, resposta: "", prazoEm: new Date(Date.parse(corpo.recebidaEm) + 15 * 86_400_000).toISOString().slice(0, 10) };
      estado.solicitacoes.unshift(pedido);
      return data(pedido);
    }
    case "PUT lgpd":
      return data(Object.assign(achar(estado.incidentes, b), corpo));
    case "PATCH lgpd":
      return data(Object.assign(achar(estado.solicitacoes, b), corpo));

    case "GET publico":
      return data({ nome: estado.escola.nome, privacidade: estado.escola.privacidade, mostrarCategoriaNoAviso: false, recuperacaoPorEmail: false });
    case "POST publico":
      return data({ protocolo: "DEMO0001", prazoEm: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10) });

    // Pagina do responsavel: /ciencia/<ocorrencia>/<aluno>.
    case "GET ciencia":
    case "POST ciencia": {
      const ocorrencia = achar(estado.ocorrencias, a);
      const envolvido = ocorrencia.envolvidos.find((e) => e.alunoId === b) ?? recusar("Link de ciência inválido.", 404);
      if (metodo === "POST") envolvido.cienciaEm ??= agora();
      return data({
        escola: estado.escola.nome,
        aluno: estado.alunos.find((x) => x.id === b)?.nome ?? "Aluno",
        data: ocorrencia.criadoEm,
        categoria: null,
        encarregadoEmail: estado.escola.privacidade?.encarregadoEmail ?? "",
        cienciaEm: envolvido.cienciaEm ?? null
      });
    }
    default:
      return undefined;
  }
}

export async function responderDemo(path: string, options: RequestInit = {}): Promise<unknown> {
  const metodo = (options.method ?? "GET").toUpperCase();
  const corpo = (typeof options.body === "string" ? JSON.parse(options.body) : {}) as Corpo;
  const url = new URL(path, "http://demo.invalid");
  const partes = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);

  if (partes[0] === "auth") {
    if (partes[1] === "login") {
      if (corpo.senha !== DEMO_SENHA) recusar(`A senha da conta demonstração é "${DEMO_SENHA}".`, 401);
      limparDemo();
      salvarEstado(estadoInicial());
      return { user: usuarioDemo("PROFESSOR") };
    }
    if (partes[1] === "sair") {
      limparDemo();
      return null;
    }
    const user = quemEsta();
    if (partes[1] === "me") return { user };
    if (partes[1] === "avatar" && ehPerfilDemo(user.papel)) return { user: { ...user, avatar: corpo } };
    return recusar("Isso não está disponível na conta demonstração.");
  }

  const estado = lerEstado();
  const resposta = rotear(estado, quemEsta(), metodo, partes, Object.fromEntries(url.searchParams), corpo);
  if (resposta === undefined) recusar("Isso não está disponível na conta demonstração.");
  if (metodo !== "GET") salvarEstado(estado);
  // Copia: quem recebe nao altera o que esta guardado.
  return resposta === null ? null : JSON.parse(JSON.stringify(resposta));
}
