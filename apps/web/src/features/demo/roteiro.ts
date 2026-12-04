// O roteiro do guia: um caso do registro ao encerramento e depois a administracao.
import { lerEstado } from "./dados";
import type { PerfilDemo } from "./sessao";

export interface Passo {
  perfil: PerfilDemo;
  titulo: string;
  texto: string;
  // O que fica iluminado. Sem alvo, o balao abre no meio da tela.
  alvo?: () => string;
  // Para onde o botao "Me leve ate la" navega quando o alvo nao esta na tela.
  rota?: () => string;
  // Passo de acao: avanca sozinho quando a pessoa faz o que foi pedido.
  feito?: () => boolean;
  // Passo com formulario: o botao Proximo so libera quando estiver preenchido.
  pronto?: () => boolean;
  exemplo?: () => void;
  // Passo que pede a troca de perfil na barra de cima.
  trocarPara?: PerfilDemo;
}

const caminho = () => window.location.pathname;
const existe = (seletor: string) => document.querySelector(seletor) !== null;
const marcado = (nome: string) => existe(`input[name="${nome}"]:checked`);

// A ocorrencia registrada no guia; sem ela (passo pulado), a primeira na etapa pedida.
function alvoDoCaso(status: string): string {
  const estado = lerEstado();
  const criada = estado.ocorrencias.find((o) => o.id === estado.criada && o.status === status);
  return (criada ?? estado.ocorrencias.find((o) => o.status === status))?.id ?? estado.ocorrencias[0]?.id ?? "";
}

// A ocorrencia aberta na tela esta neste status (ou ja passou dele).
function chegouEm(status: "EM_ANALISE" | "RESOLVIDA" | "ENCERRADA"): boolean {
  const ordem = ["REGISTRADA", "EM_ANALISE", "RESOLVIDA", "ENCERRADA"];
  const id = caminho().split("/")[2];
  const aberta = lerEstado().ocorrencias.find((o) => o.id === id);
  return Boolean(aberta) && ordem.indexOf(aberta!.status) >= ordem.indexOf(status);
}

// Preenche um campo controlado pelo React como se a pessoa tivesse digitado.
export function escrever(seletor: string, valor: string): void {
  const campo = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(seletor);
  if (!campo) return;
  const prototipo = campo instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototipo, "value")!.set!.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
}

const noDetalhe = () => /^\/ocorrencias\/(?!nova)[^/]+$/.test(caminho());
const marca = (nome: string) => () => `[data-guia="${nome}"]`;
const menu = (rota: string) => () => `.sidebar__nav a[href="${rota}"]`;
const rota = (destino: string) => () => destino;

function abrirPeloMenu(perfil: PerfilDemo, destino: string, titulo: string, texto: string): Passo {
  return { perfil, titulo, texto, alvo: menu(destino), rota: rota(destino), feito: () => caminho() === destino };
}

function olhar(perfil: PerfilDemo, destino: string, titulo: string, texto: string, seletor = "#conteudo .ui-table"): Passo {
  return { perfil, titulo, texto, alvo: () => seletor, rota: rota(destino) };
}

function trocar(de: PerfilDemo, para: PerfilDemo, rotulo: string, texto: string): Passo {
  return {
    perfil: de,
    trocarPara: para,
    titulo: `Agora: ${rotulo}`,
    texto,
    alvo: () => `[data-guia="perfil-${para}"]`
  };
}

function abrirPendencias(perfil: PerfilDemo, texto: string): Passo {
  return { perfil, titulo: "O que espera por você", texto, alvo: () => ".pendencias-card", rota: rota("/"), feito: () => caminho() === "/pendencias" };
}

function abrirCaso(perfil: PerfilDemo, status: string): Passo {
  return {
    perfil,
    titulo: "Abra a ocorrência",
    texto: "A lista vem da mais urgente para a menos. Clique na que está destacada.",
    alvo: () => `a[href="/ocorrencias/${alvoDoCaso(status)}"]`,
    rota: rota("/pendencias"),
    feito: noDetalhe
  };
}

export const ROTEIRO: Passo[] = [
  {
    perfil: "PROFESSOR",
    titulo: "Bem-vindo ao Polar",
    texto: "Esta é uma conta de demonstração, com alunos e casos inventados. Nada do que você fizer vai para o sistema da escola. Vamos acompanhar uma ocorrência do começo ao fim, passando por professor, coordenação, direção e administração."
  },
  {
    perfil: "PROFESSOR",
    titulo: "O início do professor",
    texto: "Estes números mostram só as ocorrências que o próprio professor registrou.",
    alvo: () => ".grid-4",
    rota: rota("/")
  },
  {
    perfil: "PROFESSOR",
    titulo: "Aconteceu algo na aula",
    texto: "Clique em Registrar ocorrência.",
    alvo: () => ".sidebar__cta",
    rota: rota("/ocorrencias/nova"),
    feito: () => caminho() === "/ocorrencias/nova"
  },
  {
    perfil: "PROFESSOR",
    titulo: "Quem está envolvido",
    texto: "Clique em um aluno da lista. Os nomes são inventados.",
    alvo: marca("envolvidos"),
    rota: rota("/ocorrencias/nova"),
    feito: () => existe(".envolvidos__lista li")
  },
  {
    perfil: "PROFESSOR",
    titulo: "O que aconteceu",
    texto: "Clique na categoria que melhor descreve o caso.",
    alvo: () => '[data-guia="aconteceu"] .ui-choice',
    rota: rota("/ocorrencias/nova"),
    feito: () => marcado("categoria")
  },
  {
    perfil: "PROFESSOR",
    titulo: "Conte o fato",
    texto: "Escreva o que foi dito ou feito, sem opinião. O botão abaixo preenche um exemplo.",
    alvo: () => 'label[for="descricao"]',
    rota: rota("/ocorrencias/nova"),
    pronto: () => (document.querySelector<HTMLTextAreaElement>("#descricao")?.value.length ?? 0) >= 10,
    exemplo: () => escrever("#descricao", "Conversou alto durante a explicação e não atendeu ao pedido para parar.")
  },
  {
    perfil: "PROFESSOR",
    titulo: "Prioridade e bimestre",
    texto: "Marque a gravidade do caso e o bimestre.",
    alvo: marca("prioridade"),
    rota: rota("/ocorrencias/nova"),
    pronto: () => marcado("prioridade") && marcado("bimestre")
  },
  {
    perfil: "PROFESSOR",
    titulo: "Onde foi",
    texto: "Informe o local. As testemunhas são opcionais.",
    alvo: marca("onde"),
    rota: rota("/ocorrencias/nova"),
    pronto: () => Boolean(document.querySelector<HTMLInputElement>('[data-guia="onde"] input')?.value.trim()),
    exemplo: () => escrever('[data-guia="onde"] input', "Sala 12")
  },
  {
    perfil: "PROFESSOR",
    titulo: "Envie o registro",
    texto: "Clique em Registrar.",
    alvo: marca("registrar"),
    rota: rota("/ocorrencias/nova"),
    feito: noDetalhe
  },
  {
    perfil: "PROFESSOR",
    titulo: "Registrada",
    texto: "A ocorrência agora espera a coordenação. Aqui o professor acompanha em que etapa ela está.",
    alvo: () => ".providencias",
    rota: () => `/ocorrencias/${alvoDoCaso("REGISTRADA")}`
  },
  trocar("PROFESSOR", "COORDENADOR", "a coordenação", "Na escola, cada pessoa entra com a própria conta. Aqui, clique em Coordenação na barra de cima."),

  abrirPendencias("COORDENADOR", "A coordenação vê quantas ocorrências esperam por ela. Clique no cartão Pendências."),
  abrirCaso("COORDENADOR", "REGISTRADA"),
  {
    perfil: "COORDENADOR",
    titulo: "Comece a análise",
    texto: "Clique em Colocar em análise.",
    alvo: marca("acoes"),
    rota: () => `/ocorrencias/${alvoDoCaso("REGISTRADA")}`,
    feito: () => chegouEm("EM_ANALISE")
  },
  {
    perfil: "COORDENADOR",
    titulo: "Resolva o caso",
    texto: "Depois de conversar com os envolvidos, escreva o que foi feito e clique em Marcar resolvida.",
    alvo: marca("acoes"),
    rota: () => `/ocorrencias/${alvoDoCaso("EM_ANALISE")}`,
    feito: () => chegouEm("RESOLVIDA"),
    exemplo: () => escrever('[data-guia="acoes"] textarea', "Conversa com o aluno feita e família avisada.")
  },
  {
    perfil: "COORDENADOR",
    titulo: "Nada se perde",
    texto: "Cada passo fica no histórico, com nome, data e hora. O histórico não é editado.",
    alvo: marca("historico"),
    rota: () => `/ocorrencias/${alvoDoCaso("RESOLVIDA")}`
  },
  {
    perfil: "COORDENADOR",
    titulo: "A família confirma",
    texto: "Cada responsável recebe um link próprio para confirmar que viu o aviso, e vê só o nome do próprio aluno.",
    alvo: marca("ciencia"),
    rota: () => `/ocorrencias/${alvoDoCaso("RESOLVIDA")}`
  },
  {
    perfil: "COORDENADOR",
    titulo: "Registro na Conviva",
    texto: "Um clique copia um resumo sem nomes, para colar no registro oficial da rede.",
    alvo: marca("conviva"),
    rota: () => `/ocorrencias/${alvoDoCaso("RESOLVIDA")}`
  },
  trocar("COORDENADOR", "DIRETOR", "a direção", "A coordenação fez a parte dela. Clique em Direção na barra de cima."),

  abrirPendencias("DIRETOR", "A direção vê o que já foi resolvido e espera o encerramento. Clique no cartão Pendências."),
  abrirCaso("DIRETOR", "RESOLVIDA"),
  {
    perfil: "DIRETOR",
    titulo: "Encerre o caso",
    texto: "Clique em Encerrar e confirme. Se a direção discordar, pode devolver à coordenação escrevendo o motivo.",
    alvo: marca("acoes"),
    rota: () => `/ocorrencias/${alvoDoCaso("RESOLVIDA")}`,
    feito: () => chegouEm("ENCERRADA")
  },
  {
    perfil: "DIRETOR",
    titulo: "Caso encerrado",
    texto: "Pronto: registrada, analisada, resolvida e encerrada. A partir daqui ela só pode ser consultada.",
    alvo: marca("historico"),
    rota: () => `/ocorrencias/${alvoDoCaso("ENCERRADA")}`
  },
  abrirPeloMenu("DIRETOR", "/relatorios", "Relatórios", "Clique em Relatórios no menu."),
  olhar("DIRETOR", "/relatorios", "A escola em números", "Ocorrências por turma, mês, situação e categoria, com filtros e exportação para planilha.", "#conteudo .grid-4"),
  abrirPeloMenu("DIRETOR", "/solicitacoes", "Dados pessoais", "Clique em Pedidos sobre dados no menu."),
  olhar("DIRETOR", "/solicitacoes", "Direitos de alunos e famílias", "Quem pede para ver, corrigir ou apagar dados é atendido aqui, com o prazo de 15 dias contado pelo sistema."),
  trocar("DIRETOR", "ADM", "a administração", "Falta quem cuida do cadastro. Clique em Administração na barra de cima."),

  abrirPeloMenu("ADM", "/alunos", "Alunos", "Clique em Alunos no menu."),
  olhar("ADM", "/alunos", "Cadastro de alunos", "Matrícula, turma e responsável. O histórico de cada aluno reúne todas as ocorrências dele."),
  abrirPeloMenu("ADM", "/turmas", "Turmas", "Clique em Turmas no menu."),
  olhar("ADM", "/turmas", "Turmas e virada de ano", "As turmas do ano ficam aqui. Na virada, os alunos passam para as turmas novas sem perder o histórico."),
  abrirPeloMenu("ADM", "/usuarios", "Usuários", "Clique em Usuários no menu."),
  olhar("ADM", "/usuarios", "Quem entra no sistema", "A administração cria as contas e escolhe o perfil. Cada perfil só vê o que precisa."),
  abrirPeloMenu("ADM", "/auditoria", "Auditoria", "Clique em Auditoria no menu."),
  olhar("ADM", "/auditoria", "Quem fez o quê", "Os passos que você acabou de dar aparecem aqui. Esses registros não podem ser alterados."),
  {
    perfil: "ADM",
    titulo: "Configurações",
    texto: "Clique na engrenagem, no pé do menu.",
    alvo: () => ".sidebar__config",
    rota: rota("/configuracoes"),
    feito: () => caminho() === "/configuracoes"
  },
  olhar("ADM", "/configuracoes", "Do jeito da escola", "Nome da escola, categorias, avisos à família, prazos de guarda e tema claro ou escuro.", "#conteudo .page-grid"),
  {
    perfil: "ADM",
    titulo: "Você viu o Polar inteiro",
    texto: "Pode explorar à vontade, trocando de perfil na barra de cima. Para a próxima pessoa, clique em Recomeçar."
  }
];
