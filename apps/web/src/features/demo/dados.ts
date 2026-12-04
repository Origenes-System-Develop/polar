import type { RegistroAuditoria } from "../../services/school.service";
import type {
  Aluno,
  Categoria,
  DadosEscola,
  NotificacaoOcorrencia,
  Ocorrencia,
  OcorrenciaHistorico,
  PrioridadeOcorrencia,
  StatusOcorrencia,
  Turma,
  Usuario
} from "../../services/domain";
import type { Incidente, Solicitacao } from "../lgpd/lgpd.service";
import { CHAVE_DADOS, CHAVE_GUIA, ESCOLA_DEMO,idDemo, PERFIS_DEMO, usuarioDemo, type PerfilDemo } from "./sessao";

export interface EstadoDemo {
  turmas: Turma[];
  alunos: Aluno[];
  usuarios: Usuario[];
  categorias: Categoria[];
  ocorrencias: Ocorrencia[];
  historico: OcorrenciaHistorico[];
  notificacoes: NotificacaoOcorrencia[];
  auditoria: RegistroAuditoria[];
  solicitacoes: Solicitacao[];
  incidentes: Incidente[];
  escola: DadosEscola;
  // A ocorrencia que quem esta testando registrou: o guia leva os outros perfis ate ela.
  criada: string | null;
}

const CATEGORIAS = [
  "Desrespeito",
  "Agressão verbal",
  "Agressão física",
  "Bullying ou intimidação",
  "Discriminação (racismo, homofobia etc.)",
  "Briga",
  "Atraso",
  "Saída sem autorização",
  "Ausência da sala de aula",
  "Não fez atividade",
  "Falta de material",
  "Uso indevido de celular",
  "Uniforme inadequado",
  "Indisciplina em sala",
  "Cola ou fraude em avaliação",
  "Dano ao patrimônio",
  "Furto",
  "Porte de objeto proibido",
  "Uso de cigarro, vape, álcool ou drogas",
  "Má conduta",
  "Outros"
];

const NOMES_ALUNOS: Array<[string, string]> = [
  ["Ana Exemplo", "t1"],
  ["Bruno Fictício", "t1"],
  ["Carla Teste", "t1"],
  ["Diego Modelo", "t2"],
  ["Elisa Amostra", "t2"],
  ["Felipe Ensaio", "t2"],
  ["Gabriela Simulada", "t3"],
  ["Henrique Demonstração", "t3"]
];

export function agora(): string {
  return new Date().toISOString();
}

export function novoId(): string {
  return `demo${Math.random().toString(36).slice(2, 10)}`;
}

export function nomeDoUsuario(estado: EstadoDemo, id: string): string {
  return estado.usuarios.find((u) => u.id === id)?.nome ?? "Usuário";
}

// Estado inicial: alguns casos em cada etapa, para as telas ja abrirem com conteudo.
export function estadoInicial(base: Date = new Date()): EstadoDemo {
  const ano = base.getFullYear();
  const atras = (dias: number) => new Date(base.getTime() - dias * 86_400_000).toISOString();

  const turmas: Turma[] = [
    { id: "t1", nome: "1º A", anoLetivo: ano, turno: "Manhã", tipoEnsino: "REGULAR", ativa: true },
    { id: "t2", nome: "2º B", anoLetivo: ano, turno: "Tarde", tipoEnsino: "REGULAR", ativa: true },
    { id: "t3", nome: "3º Informática", anoLetivo: ano, turno: "Integral", tipoEnsino: "TECNICO", curso: "Informática", serie: 3, ativa: true }
  ];

  // Sem telefone: um numero inventado poderia ser de alguem no WhatsApp.
  const alunos: Aluno[] = NOMES_ALUNOS.map(([nome, turmaId], i) => ({
    id: `a${i + 1}`,
    nome,
    matricula: `DEMO-${String(i + 1).padStart(3, "0")}`,
    turmaId,
    responsavelNome: `Responsável de ${nome.split(" ")[0]}`,
    responsavelContato: "",
    responsavelEmail: "",
    ativo: true,
    criadoEm: atras(60),
    atualizadoEm: atras(60)
  }));

  const usuarios: Usuario[] = PERFIS_DEMO.map(({ papel }) => ({
    id: idDemo(papel),
    nome: usuarioDemo(papel).nome,
    email: `${papel.toLowerCase()}@polar.demo`,
    papel,
    ativo: true,
    ultimoLoginEm: atras(1)
  }));

  const estado: EstadoDemo = {
    turmas,
    alunos,
    usuarios,
    categorias: CATEGORIAS.map((nome, i) => ({ id: `c${i + 1}`, nome, ativa: true, exigePapelAluno: nome.startsWith("Discriminação") })),
    ocorrencias: [],
    historico: [],
    notificacoes: [],
    auditoria: [],
    solicitacoes: [
      {
        id: "s1",
        tipo: "ACESSO",
        alunoId: "a2",
        solicitante: "Responsável de Bruno",
        vinculo: "Mãe",
        recebidaEm: atras(4).slice(0, 10),
        prazoEm: atras(-11).slice(0, 10),
        situacao: "ABERTA",
        resposta: ""
      }
    ],
    incidentes: [],
    escola: {
      nome: ESCOLA_DEMO,
      cursosTecnicos: { oferece: true, serieInicial: 1, serieFinal: 3, cursos: ["Informática"] },
      prazoAuditoriaAnos: 5,
      prazoGuardaAnos: 5,
      avisoResponsavel: { prioridadeMinima: "MEDIA", mostrarCategoria: false },
      privacidade: {
        controlador: "Escola Demonstração (dados fictícios)",
        encarregadoNome: "Encarregado Demo",
        encarregadoEmail: "privacidade@polar.demo",
        baseLegal: "Exemplo para demonstração",
        canalAtendimento: "Secretaria",
        controladorContato: "Secretaria da escola"
      },
      consentimento: { exigido: false, termo: "" }
    },
    criada: null
  };

  const casos: Array<[string, string, PrioridadeOcorrencia, StatusOcorrencia, number, string]> = [
    ["a4", "Uso indevido de celular", "BAIXA", "REGISTRADA", 1, "Usou o celular durante a prova depois do aviso para guardar."],
    ["a5", "Atraso", "BAIXA", "REGISTRADA", 5, "Chegou depois do início da aula pela terceira vez na semana."],
    ["a7", "Dano ao patrimônio", "ALTA", "EM_ANALISE", 9, "Riscou a carteira do laboratório com um objeto de metal."],
    ["a2", "Desrespeito", "MEDIA", "RESOLVIDA", 12, "Interrompeu a explicação e respondeu de forma agressiva ao colega."],
    ["a1", "Não fez atividade", "BAIXA", "ENCERRADA", 30, "Não entregou o trabalho do bimestre no prazo combinado."]
  ];

  casos.forEach(([alunoId, categoria, prioridade, status, dias, descricao], i) => {
    const id = `o${i + 1}`;
    estado.ocorrencias.push({
      id,
      alunoId,
      envolvidos: [{ alunoId, papel: "AUTOR" }],
      categoria,
      prioridade,
      bimestre: 4,
      descricao,
      local: "Sala 12",
      testemunhas: "",
      status,
      criadoPorId: idDemo("PROFESSOR"),
      criadoEm: atras(dias),
      atualizadoEm: atras(dias)
    });
    const passos: Array<[StatusOcorrencia, string, PerfilDemo]> = [["REGISTRADA", "Ocorrencia registrada", "PROFESSOR"]];
    if (status !== "REGISTRADA") passos.push(["EM_ANALISE", "Status alterado de REGISTRADA para EM_ANALISE", "COORDENADOR"]);
    if (status === "RESOLVIDA" || status === "ENCERRADA") passos.push(["RESOLVIDA", "Status alterado de EM_ANALISE para RESOLVIDA", "COORDENADOR"]);
    if (status === "ENCERRADA") passos.push(["ENCERRADA", "Status alterado de RESOLVIDA para ENCERRADA", "DIRETOR"]);
    passos.forEach(([novo, acao, papel], j) => {
      const quando = atras(dias - j * 0.2);
      estado.historico.push({
        id: `${id}h${j}`,
        ocorrenciaId: id,
        status: novo,
        acao,
        observacao: null,
        usuarioId: idDemo(papel),
        usuarioNome: usuarioDemo(papel).nome,
        criadoEm: quando
      });
      estado.auditoria.push({
        id: `${id}x${j}`,
        usuarioId: idDemo(papel),
        usuarioNome: usuarioDemo(papel).nome,
        acao: j === 0 ? "OCORRENCIA_CRIADA" : "OCORRENCIA_STATUS_ALTERADO",
        entidade: "ocorrencias",
        entidadeId: id,
        metadata: {},
        criadoEm: quando
      });
    });
    (["COORDENACAO", "DIRECAO", "RESPONSAVEL"] as const).forEach((destinatario) =>
      estado.notificacoes.push({
        id: `${id}${destinatario}`,
        ocorrenciaId: id,
        destinatario,
        alunoId: destinatario === "RESPONSAVEL" ? alunoId : null,
        resultado: "NAO_ENVIADO",
        criadoEm: atras(dias)
      })
    );
  });

  return estado;
}

export function lerEstado(): EstadoDemo {
  try {
    const salvo = localStorage.getItem(CHAVE_DADOS);
    if (salvo) return JSON.parse(salvo) as EstadoDemo;
  } catch {
    // Dado ilegivel: recomeca.
  }
  const novo = estadoInicial();
  salvarEstado(novo);
  return novo;
}

export function salvarEstado(estado: EstadoDemo): void {
  localStorage.setItem(CHAVE_DADOS, JSON.stringify(estado));
}

// Zera tudo o que a demonstracao guardou, inclusive as pendencias marcadas como vistas.
export function limparDemo(): void {
  localStorage.removeItem(CHAVE_DADOS);
  localStorage.removeItem(CHAVE_GUIA);
  PERFIS_DEMO.forEach(({ papel }) => localStorage.removeItem(`polar:pendencias-vistas:${idDemo(papel)}`));
}
