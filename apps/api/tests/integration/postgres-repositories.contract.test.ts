// Teste de contrato dos repositorios PostgreSQL.
// So roda quando TEST_DATABASE_URL aponta para um Postgres com o schema aplicado
// (ex: postgresql://polar:senha@localhost:5432/polar_test). Sem a variavel, e
// ignorado e o CI permanece verde sem banco.
//
// E a prova real da migracao MySQL -> PostgreSQL: cobre acentuacao PT-BR,
// integridade de boolean e data, NUMERIC voltando como number, atomicidade da
// transacao de status + historico e deteccao de duplicata.
//
// ATENCAO: o banco de teste e TRUNCADO no inicio de cada execucao.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PapelUsuario,
  PrioridadeOcorrencia,
  StatusOcorrencia,
  TipoEnsino,
  type Aluno,
  type Ocorrencia,
  type OcorrenciaHistorico,
  type Turma,
  type Usuario,
  CATEGORIAS_COM_PAPEL_OBRIGATORIO,
  CATEGORIAS_OCORRENCIA,
  PapelAluno
} from "../../src/shared/domain.js";
import { agoraIso, novoId } from "../../src/shared/utils/ids.js";
import { createJsonRepositories, type Repositories } from "../../src/shared/services.js";
import { createMemoryDatabase } from "../../src/shared/database/database.js";
import { redefinirSenhaManual } from "../../src/modules/users/redefinir-senha-manual.js";

const url = process.env.TEST_DATABASE_URL;

// O mesmo contrato nos dois bancos: o que o banco em arquivo aceita o PostgreSQL tambem aceita, e
// vice-versa. Os casos marcados com `soNoPostgres` conferem regras que so o banco real tem
// (gatilhos, restricoes e SQL).
const bancos = [
  { nome: "banco em arquivo (memoria)", postgres: false },
  ...(url ? [{ nome: "PostgreSQL", postgres: true }] : [])
];

describe.each(bancos)("repositorios: $nome (contrato)", ({ postgres }) => {
  let repos: Repositories;
  let close: () => Promise<void> = async () => {};
  let consultar: (sql: string, valores?: unknown[]) => Promise<unknown> = async () => null;
  const soNoPostgres = it.runIf(postgres);

  beforeAll(async () => {
    if (!postgres) {
      repos = createJsonRepositories(createMemoryDatabase());
      return;
    }
    const { createPostgresPool, createPostgresRepositories } = await import(
      "../../src/shared/database/postgres/index.js"
    );
    const pool = createPostgresPool({ url: url as string, ssl: process.env.TEST_DATABASE_SSL === "true" });
    repos = createPostgresRepositories(pool);
    consultar = (sql, valores) => pool.query(sql, valores);
    close = async () => {
      await pool.end();
    };

    // TRUNCATE unico com CASCADE: o Postgres resolve a ordem das FKs sozinho,
    // sem precisar desligar a checagem de chave estrangeira como no MySQL.
    await pool.query(
      "SET LOCAL polar.excecao = 'reset'; TRUNCATE TABLE audit_logs, solicitacoes_titular, incidentes, notificacoes_ocorrencia, faltas, notas, ocorrencia_historico, ocorrencias, alunos_turmas_historico, alunos, turmas, users RESTART IDENTITY CASCADE"
    );
  });

  afterAll(async () => {
    await close();
  });

  function novoUsuario(): Usuario {
    const now = agoraIso();
    return {
      id: novoId(),
      nome: `Professor Contrato ${now}`,
      email: `contrato-${novoId()}@escola.demo`,
      papel: PapelUsuario.PROFESSOR,
      senhaHash: "$2a$10$hashficticiodetestesomente0000000000000000000000000",
      ativo: true,
      precisaTrocarSenha: false,
      tentativasLoginInvalidas: 0,
      versaoToken: 0,
      bloqueadoAte: null,
      ultimoLoginEm: null,
      criadoEm: now,
      atualizadoEm: now
    };
  }

  it("cria e le usuario com datas e booleanos integros", async () => {
    const usuario = novoUsuario();
    await repos.users.create(usuario);

    const lido = await repos.users.findById(usuario.id);
    expect(lido).not.toBeNull();
    expect(lido?.email).toBe(usuario.email);
    expect(lido?.ativo).toBe(true);
    expect(lido?.precisaTrocarSenha).toBe(false);
    expect(lido?.bloqueadoAte).toBeNull();
    expect(new Date(lido?.criadoEm ?? "").getTime()).toBe(new Date(usuario.criadoEm).getTime());

    const porEmail = await repos.users.findByEmail(usuario.email.toUpperCase());
    expect(porEmail?.id).toBe(usuario.id);
  });

  // DECIMAL(4,2) virou NUMERIC(4,2). O driver pg devolve NUMERIC como string por
  // padrao, e o dominio tipa `valor: number` -- este teste guarda o parser de tipo
  // registrado em postgres-client.ts. Sem ele, a quebra e silenciosa.
  it("devolve nota NUMERIC como number, e nao string", async () => {
    const now = agoraIso();
    const usuario = novoUsuario();
    await repos.users.create(usuario);

    const turma: Turma = {
      id: novoId(),
      nome: `Turma Nota ${novoId().slice(0, 6)}`,
      anoLetivo: 2026,
      turno: "Manhã",
      tipoEnsino: TipoEnsino.REGULAR,
      ativa: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.turmas.create(turma);

    const aluno: Aluno = {
      id: novoId(),
      nome: "Aluno Nota",
      matricula: `M-${novoId().slice(0, 8)}`,
      turmaId: turma.id,
      responsavelNome: "",
      responsavelContato: "",
      responsavelEmail: "",
      ativo: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.alunos.create(aluno);

    await repos.notas.create({
      id: novoId(),
      alunoId: aluno.id,
      disciplina: "Banco de Dados",
      valor: 8.5,
      etapa: "1º bimestre",
      professorId: usuario.id,
      data: "2026-03-10",
      criadoEm: now
    });

    const notas = await repos.notas.listByAluno(aluno.id);
    expect(notas).toHaveLength(1);
    expect(typeof notas[0]?.valor).toBe("number");
    expect(notas[0]?.valor).toBe(8.5);
    // DATE e dia civil: precisa voltar exatamente como foi gravado, sem
    // deslocamento de fuso ao passar por Date.
    expect(notas[0]?.data).toBe("2026-03-10");
  });

  it("preserva acentuacao PT-BR em turmas, alunos e ocorrencias (UTF8)", async () => {
    const now = agoraIso();
    const usuario = novoUsuario();
    await repos.users.create(usuario);

    const turma: Turma = {
      id: novoId(),
      nome: `3ºB - Programação ${novoId().slice(0, 6)}`,
      anoLetivo: 2026,
      turno: "Manhã",
      tipoEnsino: TipoEnsino.TECNICO,
      ativa: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.turmas.create(turma);

    const aluno: Aluno = {
      id: novoId(),
      nome: "João Não-Silva Àcêntós",
      matricula: `M-${novoId().slice(0, 8)}`,
      turmaId: turma.id,
      responsavelNome: "Responsável Ção",
      responsavelContato: "(11) 90000-0000",
      responsavelEmail: "",
      ativo: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.alunos.create(aluno);

    const ocorrencia: Ocorrencia = {
      id: novoId(),
      alunoId: aluno.id,
      envolvidos: [{ alunoId: aluno.id, papel: PapelAluno.NAO_INFORMADO }],
      categoria: "Não fez atividade",
      bimestre: 3,
      prioridade: PrioridadeOcorrencia.MEDIA,
      descricao: "Dano ao patrimônio não confirmado; observação com acentuação: ãõçéíú.",
      local: "Pátio",
      testemunhas: "",
      status: StatusOcorrencia.REGISTRADA,
      criadoPorId: usuario.id,
      criadoEm: now,
      atualizadoEm: now
    };
    const historico: OcorrenciaHistorico = {
      id: novoId(),
      ocorrenciaId: ocorrencia.id,
      status: StatusOcorrencia.REGISTRADA,
      acao: "Ocorrencia registrada",
      observacao: null,
      usuarioId: usuario.id,
      criadoEm: now
    };
    await repos.ocorrencias.create(ocorrencia, historico);

    const lida = await repos.ocorrencias.findById(ocorrencia.id);
    expect(lida?.categoria).toBe("Não fez atividade");
    expect(lida?.descricao).toContain("ãõçéíú");
    expect(lida?.bimestre).toBe(3);
    expect((await repos.ocorrencias.listByBimestre(3)).map((o) => o.id)).toContain(ocorrencia.id);
    expect((await repos.ocorrencias.listByBimestre(1)).map((o) => o.id)).not.toContain(ocorrencia.id);
    expect(lida?.envolvidos).toEqual([{ alunoId: aluno.id, papel: PapelAluno.NAO_INFORMADO, cienciaEm: null }]);
    const ciente = await repos.ocorrencias.registrarCiencia(ocorrencia.id, aluno.id, now);
    expect(ciente?.envolvidos[0]?.cienciaEm).toBe(now);
    // A segunda confirmacao nao sobrescreve a primeira.
    const deNovo = await repos.ocorrencias.registrarCiencia(ocorrencia.id, aluno.id, new Date(Date.parse(now) + 60_000).toISOString());
    expect(deNovo?.envolvidos[0]?.cienciaEm).toBe(now);

    const alunoLido = await repos.alunos.findById(aluno.id);
    expect(alunoLido?.nome).toBe("João Não-Silva Àcêntós");
  });

  it("grava transicao de status e historico atomicamente", async () => {
    const now = agoraIso();
    const usuario = novoUsuario();
    await repos.users.create(usuario);

    const turma: Turma = {
      id: novoId(),
      nome: `Turma Contrato ${novoId().slice(0, 6)}`,
      anoLetivo: 2026,
      turno: "Tarde",
      tipoEnsino: TipoEnsino.REGULAR,
      ativa: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.turmas.create(turma);

    const aluno: Aluno = {
      id: novoId(),
      nome: "Aluno Contrato",
      matricula: `M-${novoId().slice(0, 8)}`,
      turmaId: turma.id,
      responsavelNome: "",
      responsavelContato: "",
      responsavelEmail: "",
      ativo: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.alunos.create(aluno);

    const ocorrencia: Ocorrencia = {
      id: novoId(),
      alunoId: aluno.id,
      envolvidos: [{ alunoId: aluno.id, papel: PapelAluno.NAO_INFORMADO }],
      categoria: "Desrespeito",
      bimestre: 1,
      prioridade: PrioridadeOcorrencia.ALTA,
      descricao: "Ocorrencia para teste de transicao.",
      local: "",
      testemunhas: "",
      status: StatusOcorrencia.REGISTRADA,
      criadoPorId: usuario.id,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.ocorrencias.create(ocorrencia, {
      id: novoId(),
      ocorrenciaId: ocorrencia.id,
      status: StatusOcorrencia.REGISTRADA,
      acao: "Ocorrencia registrada",
      observacao: null,
      usuarioId: usuario.id,
      criadoEm: now
    });

    const depois = agoraIso();
    const atualizada = await repos.ocorrencias.updateWithHistorico(
      ocorrencia.id,
      (atual) => ({ ...atual, status: StatusOcorrencia.EM_ANALISE, atualizadoEm: depois }),
      {
        id: novoId(),
        ocorrenciaId: ocorrencia.id,
        status: StatusOcorrencia.EM_ANALISE,
        acao: "Status alterado de REGISTRADA para EM_ANALISE",
        observacao: "Assumido pela coordenação.",
        usuarioId: usuario.id,
        criadoEm: depois
      }
    );

    expect(atualizada?.status).toBe(StatusOcorrencia.EM_ANALISE);

    const historico = await repos.ocorrencias.listHistorico(ocorrencia.id);
    expect(historico).toHaveLength(2);
    expect(historico[1]?.observacao).toBe("Assumido pela coordenação.");

    // Updater que lanca (revalidacao de status) desfaz a transacao inteira.
    await expect(
      repos.ocorrencias.updateWithHistorico(ocorrencia.id, () => {
        throw new Error("status mudou");
      })
    ).rejects.toThrow("status mudou");
    expect(await repos.ocorrencias.listHistorico(ocorrencia.id)).toHaveLength(2);

    // Historico em forma de funcao recebe o registro lido dentro da transacao.
    await repos.ocorrencias.updateWithHistorico(
      ocorrencia.id,
      (atual) => ({ ...atual, status: StatusOcorrencia.RESOLVIDA, atualizadoEm: agoraIso() }),
      (anterior) => ({
        id: novoId(),
        ocorrenciaId: ocorrencia.id,
        status: StatusOcorrencia.RESOLVIDA,
        acao: `Status alterado de ${anterior.status} para RESOLVIDA`,
        observacao: null,
        usuarioId: usuario.id,
        criadoEm: agoraIso()
      })
    );
    const comResolucao = await repos.ocorrencias.listHistorico(ocorrencia.id);
    expect(comResolucao[2]?.acao).toBe("Status alterado de EM_ANALISE para RESOLVIDA");

    // updateWithHistorico de id inexistente nao grava nada.
    const inexistente = await repos.ocorrencias.updateWithHistorico(novoId(), (atual) => atual);
    expect(inexistente).toBeNull();
  });

  it("detecta duplicata em janela curta e filtra por criador", async () => {
    const now = agoraIso();
    const usuario = novoUsuario();
    await repos.users.create(usuario);

    const turma: Turma = {
      id: novoId(),
      nome: `Turma Dup ${novoId().slice(0, 6)}`,
      anoLetivo: 2026,
      turno: "Manhã",
      tipoEnsino: TipoEnsino.REGULAR,
      ativa: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.turmas.create(turma);

    const aluno: Aluno = {
      id: novoId(),
      nome: "Aluno Dup",
      matricula: `M-${novoId().slice(0, 8)}`,
      turmaId: turma.id,
      responsavelNome: "",
      responsavelContato: "",
      responsavelEmail: "",
      ativo: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.alunos.create(aluno);

    const ocorrencia: Ocorrencia = {
      id: novoId(),
      alunoId: aluno.id,
      envolvidos: [{ alunoId: aluno.id, papel: PapelAluno.NAO_INFORMADO }],
      categoria: "Atraso",
      bimestre: 2,
      prioridade: PrioridadeOcorrencia.BAIXA,
      descricao: "Chegou atrasado após o intervalo.",
      local: "",
      testemunhas: "",
      status: StatusOcorrencia.REGISTRADA,
      criadoPorId: usuario.id,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.ocorrencias.create(ocorrencia, {
      id: novoId(),
      ocorrenciaId: ocorrencia.id,
      status: StatusOcorrencia.REGISTRADA,
      acao: "Ocorrencia registrada",
      observacao: null,
      usuarioId: usuario.id,
      criadoEm: now
    });

    const duplicata = await repos.ocorrencias.findDuplicate({
      // Basta um dos alunos informados ja estar no registro igual.
      alunoIds: [novoId(), aluno.id],
      categoria: "atraso",
      descricao: "chegou atrasado após o intervalo.",
      criadoPorId: usuario.id,
      desde: new Date(Date.now() - 5 * 60 * 1000)
    });
    expect(duplicata?.id).toBe(ocorrencia.id);

    const outroCriador = await repos.ocorrencias.findDuplicate({
      alunoIds: [aluno.id],
      categoria: "atraso",
      descricao: "chegou atrasado após o intervalo.",
      criadoPorId: novoId(),
      desde: new Date(Date.now() - 5 * 60 * 1000)
    });
    expect(outroCriador).toBeNull();
  });

  // T36: a restricao uq_faltas_aluno_data virava 500 INTERNAL_ERROR.
  it("recusa segunda falta do mesmo aluno no mesmo dia (409, nao 500)", async () => {
    const now = agoraIso();
    const usuario = novoUsuario();
    await repos.users.create(usuario);

    const turma: Turma = {
      id: novoId(),
      nome: `Turma Falta ${novoId().slice(0, 6)}`,
      anoLetivo: 2026,
      turno: "Manhã",
      tipoEnsino: TipoEnsino.REGULAR,
      ativa: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.turmas.create(turma);

    const aluno: Aluno = {
      id: novoId(),
      nome: "Aluno Falta",
      matricula: `M-${novoId().slice(0, 8)}`,
      turmaId: turma.id,
      responsavelNome: "",
      responsavelContato: "",
      responsavelEmail: "",
      ativo: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.alunos.create(aluno);

    const base = { alunoId: aluno.id, data: "2026-11-20", justificativa: null, registradaPorId: usuario.id, criadoEm: now };
    await repos.faltas.create({ ...base, id: novoId() });
    await expect(repos.faltas.create({ ...base, id: novoId() })).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });
    expect(await repos.faltas.listByAluno(aluno.id)).toHaveLength(1);
  });

  async function ocorrenciaComHistorico(nomeDoAluno: string, descricao: string) {
    const now = agoraIso();
    const usuario = novoUsuario();
    await repos.users.create(usuario);
    const turma: Turma = {
      id: novoId(),
      nome: `Turma ${novoId().slice(0, 12)}`,
      anoLetivo: 2026,
      turno: "Manhã",
      tipoEnsino: TipoEnsino.REGULAR,
      ativa: true,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.turmas.create(turma);
    const aluno: Aluno = {
      id: novoId(),
      nome: nomeDoAluno,
      matricula: `M-${novoId().slice(0, 12)}`,
      turmaId: turma.id,
      responsavelNome: "Responsável",
      responsavelContato: "",
      responsavelEmail: "responsavel@escola.demo",
      ativo: false,
      criadoEm: now,
      atualizadoEm: now
    };
    await repos.alunos.create(aluno);
    const ocorrencia: Ocorrencia = {
      id: novoId(),
      alunoId: aluno.id,
      envolvidos: [{ alunoId: aluno.id, papel: PapelAluno.NAO_INFORMADO }],
      categoria: "Atraso",
      bimestre: 1,
      prioridade: PrioridadeOcorrencia.BAIXA,
      descricao,
      local: "Sala",
      testemunhas: "",
      status: StatusOcorrencia.REGISTRADA,
      criadoPorId: usuario.id,
      criadoEm: now,
      atualizadoEm: now
    };
    const historico: OcorrenciaHistorico = {
      id: novoId(),
      ocorrenciaId: ocorrencia.id,
      status: StatusOcorrencia.REGISTRADA,
      acao: "Ocorrencia registrada",
      observacao: `Conversa com a família de ${nomeDoAluno}.`,
      usuarioId: usuario.id,
      criadoEm: now
    };
    await repos.ocorrencias.create(ocorrencia, historico);
    const log = {
      id: novoId(),
      usuarioId: usuario.id,
      acao: "TESTE",
      entidade: "alunos",
      entidadeId: aluno.id,
      metadata: { nota: `cadastro de ${nomeDoAluno}` },
      criadoEm: now
    };
    await repos.audit.create(log);
    return { usuario, aluno, ocorrencia, historico, log };
  }

  soNoPostgres("historico e auditoria recusam UPDATE, DELETE e TRUNCATE", async () => {
    const { historico, log } = await ocorrenciaComHistorico("Aluno Protegido", "Registro protegido no banco.");
    const recusadas: Array<[string, unknown[]]> = [
      ["UPDATE ocorrencia_historico SET observacao = 'outra' WHERE id = $1", [historico.id]],
      ["DELETE FROM ocorrencia_historico WHERE id = $1", [historico.id]],
      ["UPDATE audit_logs SET metadata = '{}'::jsonb WHERE id = $1", [log.id]],
      ["DELETE FROM audit_logs WHERE id = $1", [log.id]],
      ["TRUNCATE ocorrencia_historico", []],
      ["TRUNCATE audit_logs", []],
      // A excecao da anonimizacao nao abre outra coluna, outro texto nem a exclusao.
      ["BEGIN; SET LOCAL polar.excecao = 'anonimizacao'; DELETE FROM audit_logs; COMMIT", []],
      ["BEGIN; SET LOCAL polar.excecao = 'anonimizacao'; UPDATE ocorrencia_historico SET observacao = 'texto livre'; COMMIT", []],
      ["BEGIN; SET LOCAL polar.excecao = 'anonimizacao'; UPDATE ocorrencia_historico SET acao = 'x', observacao = '[Texto removido]'; COMMIT", []],
      ["BEGIN; SET LOCAL polar.excecao = 'anonimizacao'; UPDATE audit_logs SET acao = 'x'; COMMIT", []]
    ];
    for (const [sql, valores] of recusadas) {
      await expect(consultar(sql, valores), sql).rejects.toThrow(/aceita apenas inclusoes/);
      // Os comandos em bloco deixam a conexao em transacao abortada.
      await consultar("ROLLBACK");
    }
    expect(await repos.ocorrencias.listHistorico(historico.ocorrenciaId)).toMatchObject([{ observacao: historico.observacao }]);
  });

  it("anonimiza o aluno em todas as tabelas numa transacao so", async () => {
    const nome = `Zuleide Contrato ${novoId().slice(0, 6)}`;
    const dele = await ocorrenciaComHistorico(nome, "Relato sobre o próprio aluno.");
    const outra = await ocorrenciaComHistorico("Colega Contrato", `Discutiu com ${nome.toUpperCase()} no pátio.`);
    await repos.faltas.create({
      id: novoId(),
      alunoId: dele.aluno.id,
      data: "2026-03-10",
      justificativa: "Consulta médica",
      registradaPorId: dele.usuario.id,
      criadoEm: agoraIso()
    });

    const linhas = await repos.anonimizacao.anonimizar(
      {
        aluno: { ...dele.aluno, nome: "Aluno anonimizado", matricula: `ANON-${novoId().slice(0, 8)}`, responsavelEmail: "" },
        termos: [nome, dele.aluno.matricula]
      },
      (contagem) => ({ ...dele.log, id: novoId(), acao: "ALUNO_ANONIMIZADO", metadata: { ...contagem } })
    );

    expect(linhas).toEqual({ ocorrencias: 1, historico: 1, faltas: 1, outrasOcorrencias: 1, auditoria: 1, solicitacoes: 0 });
    expect((await repos.ocorrencias.listHistorico(dele.ocorrencia.id))[0]?.observacao).toMatch(/^\[Texto removido/);
    expect((await repos.ocorrencias.findById(outra.ocorrencia.id))?.descricao).toBe("Discutiu com [aluno anonimizado] no pátio.");
    expect((await repos.faltas.listByAluno(dele.aluno.id))[0]?.justificativa).toBeNull();
    const auditoria = await repos.audit.list();
    expect(auditoria.find((item) => item.id === dele.log.id)?.metadata).toEqual({ nota: "cadastro de [aluno anonimizado]" });
    // Fim da transacao: a excecao nao vaza para a conexao devolvida ao pool.
    if (postgres) {
      await expect(consultar("DELETE FROM audit_logs WHERE id = $1", [dele.log.id])).rejects.toThrow(/aceita apenas inclusoes/);
    }
  });

  it("soma tentativas de login numa janela e recomeca quando ela vence", async () => {
    const chave = novoId().replace(/-/g, "").padEnd(64, "0");
    const inicio = new Date("2026-03-10T12:00:00.000Z");
    const somas = await Promise.all(Array.from({ length: 5 }, () => repos.tentativasLogin.registrar(chave, inicio, 60_000)));
    expect(somas.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(await repos.tentativasLogin.registrar(chave, new Date(inicio.getTime() + 59_000), 60_000)).toBe(6);
    expect(await repos.tentativasLogin.registrar(chave, new Date(inicio.getTime() + 60_000), 60_000)).toBe(1);
  });

  soNoPostgres("le as 21 categorias do banco e liga a ocorrencia a categoria pelo texto", async () => {
    const categorias = await repos.categorias.listAtivas();
    expect(categorias.map((item) => item.nome)).toEqual([...CATEGORIAS_OCORRENCIA]);

    const { ocorrencia } = await ocorrenciaComHistorico("Aluno Categoria", "Registro para conferir a categoria.");
    const ligada = async () =>
      ((await consultar("SELECT categoria_id FROM ocorrencias WHERE id = $1", [ocorrencia.id])) as { rows: unknown[] }).rows;
    expect(await ligada()).toEqual([{ categoria_id: "categoria-atraso" }]);
    await repos.ocorrencias.updateWithHistorico(ocorrencia.id, (atual) => ({ ...atual, categoria: "Texto antigo" }));
    expect(await ligada()).toEqual([{ categoria_id: null }]);
  });

  it("consulta a auditoria com filtros e pagina", async () => {
    const { usuario, aluno, log } = await ocorrenciaComHistorico("Aluno Consulta", "Registro para a consulta da auditoria.");
    for (const minutos of [1, 2]) {
      await repos.audit.create({ ...log, id: novoId(), criadoEm: new Date(Date.parse(log.criadoEm) + minutos * 60_000).toISOString() });
    }
    const filtro = { usuarioId: usuario.id, acao: "TESTE", entidade: "alunos", entidadeId: aluno.id };
    const segunda = await repos.audit.consultar(filtro, 2, 2);
    expect(segunda.total).toBe(3);
    expect(segunda.itens.map((item) => item.id)).toEqual([log.id]);
    expect((await repos.audit.consultar({ ...filtro, de: new Date(Date.parse(log.criadoEm) + 90_000).toISOString() }, 10, 1)).total).toBe(1);
    expect(await repos.audit.existe(filtro)).toBe(true);
    expect(await repos.audit.existe({ ...filtro, entidadeId: null })).toBe(false);
  });

  soNoPostgres("limpa so a auditoria que passou do prazo e registra a limpeza", async () => {
    const { log } = await ocorrenciaComHistorico("Aluno Prazo", "Registro para o prazo da auditoria.");
    const antigo = { ...log, id: novoId(), criadoEm: "2000-01-01T00:00:00.000Z" };
    await repos.audit.create(antigo);
    const limpar = async () => ((await consultar("SELECT limpar_auditoria() AS n")) as { rows: [{ n: number }] }).rows[0].n;
    const apagarComExcecao = (id: string) =>
      consultar(`BEGIN; SET LOCAL polar.excecao = 'limpeza'; DELETE FROM audit_logs WHERE id = '${id}'; COMMIT`);

    // Sem prazo definido nada e apagado, nem pedindo a excecao.
    await repos.configuracoes.set("auditoria_anos", "");
    expect(await limpar()).toBe(0);
    await expect(apagarComExcecao(antigo.id)).rejects.toThrow(/aceita apenas inclusoes/);
    await consultar("ROLLBACK");

    await repos.configuracoes.set("auditoria_anos", "5");
    await expect(apagarComExcecao(log.id)).rejects.toThrow(/aceita apenas inclusoes/);
    await consultar("ROLLBACK");
    expect(await limpar()).toBe(1);
    const restantes = await repos.audit.list();
    expect(restantes.some((item) => item.id === antigo.id)).toBe(false);
    expect(restantes.some((item) => item.id === log.id)).toBe(true);
    expect(restantes.find((item) => item.acao === "AUDITORIA_LIMPA")?.metadata).toEqual({ ator: "sistema", apagadas: 1, anos: 5 });
    expect(await limpar()).toBe(0);
    await repos.configuracoes.set("auditoria_anos", "");
  });

  soNoPostgres("recusa registro de auditoria sem autor nem ator", async () => {
    const base = { id: novoId(), usuarioId: null, acao: "SEM_AUTOR", entidade: "alunos", entidadeId: null, metadata: {}, criadoEm: agoraIso() };
    await expect(repos.audit.create(base)).rejects.toThrow(/ck_audit_logs_autor/);
    await repos.audit.create({ ...base, metadata: { ator: "sistema" } });
    await repos.audit.create({ ...base, id: novoId(), acao: "CIENCIA_RESPONSAVEL" });
  });

  it("grava e le o link de ciencia e as categorias da escola", async () => {
    const { ocorrencia, aluno } = await ocorrenciaComHistorico("Aluno Link", "Registro para o link de ciencia.");
    expect((await repos.ocorrencias.lerLinksCiencia(ocorrencia.id)).get(aluno.id)?.nonce ?? "").toBe("");
    const link = { nonce: "abc123", geradoEm: "2026-11-29T12:00:00.000Z" };
    await repos.ocorrencias.renovarLinkCiencia(ocorrencia.id, aluno.id, link);
    expect((await repos.ocorrencias.lerLinksCiencia(ocorrencia.id)).get(aluno.id)).toEqual(link);

    const nome = `Categoria ${novoId().slice(0, 8)}`;
    const nova = { nome, ativa: true, exigePapelAluno: false };
    const criada = await repos.categorias.criar({ id: novoId(), ...nova });
    expect((await repos.categorias.listAtivas()).at(-1)?.nome).toBe(nome);
    await expect(repos.categorias.criar({ id: novoId(), ...nova })).rejects.toThrow(/Ja existe/);
    expect(await repos.categorias.definirExigePapel(criada.id, true)).toEqual({ ...criada, exigePapelAluno: true });
    expect(await repos.categorias.definirExigePapel("nao-existe", true)).toBeNull();
    expect(await repos.categorias.definirAtiva(criada.id, false)).toEqual({ ...criada, ativa: false, exigePapelAluno: true });
    expect(await repos.categorias.definirAtiva("nao-existe", true)).toBeNull();
    expect((await repos.categorias.listTodas()).some((item) => item.id === criada.id)).toBe(true);
    await consultar("DELETE FROM categorias_ocorrencia WHERE id = $1", [criada.id]);
  });

  it("grava o papel do aluno, os perfis novos e comeca exigindo o papel so em discriminacao", async () => {
    const exigem = (await repos.categorias.listAtivas()).filter((c) => c.exigePapelAluno).map((c) => c.nome);
    expect(exigem).toEqual([...CATEGORIAS_COM_PAPEL_OBRIGATORIO]);

    for (const papel of [PapelUsuario.FUNCIONARIO, PapelUsuario.VICE_COORDENADOR, PapelUsuario.VICE_DIRETOR]) {
      const usuario = { ...novoUsuario(), papel };
      await repos.users.create(usuario);
      expect((await repos.users.findById(usuario.id))?.papel).toBe(papel);
    }

    const { ocorrencia, aluno } = await ocorrenciaComHistorico("Aluno Papel", "Registro para conferir o papel do aluno.");
    const papel = async () => (await repos.ocorrencias.findById(ocorrencia.id))?.envolvidos[0]?.papel;
    expect(await papel()).toBe(PapelAluno.NAO_INFORMADO);
    await repos.ocorrencias.updateWithHistorico(ocorrencia.id, (atual) => ({
      ...atual,
      envolvidos: [{ alunoId: aluno.id, papel: PapelAluno.VITIMA }]
    }));
    expect(await papel()).toBe(PapelAluno.VITIMA);
  });

  // Uma ocorrencia com muitos alunos: ordem, papeis, ciencia de cada um, entrada e saida.
  it("grava varios alunos, preserva a ciencia de quem fica e apaga os dados de um sem perder os dos outros", async () => {
    const base = await ocorrenciaComHistorico(`Vilma Multi ${novoId().slice(0, 6)}`, "Registro que vai ganhar colegas.");
    const colegas: Aluno[] = [];
    for (let i = 1; i <= 7; i++) {
      const colega = { ...base.aluno, id: novoId(), nome: `Colega Multi ${i} ${novoId().slice(0, 6)}`, matricula: `MU-${novoId().slice(0, 8)}` };
      await repos.alunos.create(colega);
      colegas.push(colega);
    }
    const { id } = base.ocorrencia;
    const em = "2026-11-30T12:00:00.000Z";
    await repos.ocorrencias.registrarCiencia(id, base.aluno.id, em);
    const lista = [base.aluno, ...colegas].map((a, i) => ({ alunoId: a.id, papel: i === 0 ? PapelAluno.VITIMA : PapelAluno.AUTOR }));
    const descricao = `${base.aluno.nome} e ${colegas[0]!.nome} discutiram.`;
    const depois = "2026-11-30T13:00:00.000Z";
    const salva = await repos.ocorrencias.updateWithHistorico(
      id,
      (atual) => ({ ...atual, descricao, envolvidos: lista, atualizadoEm: depois }),
      { ...base.historico, id: novoId(), observacao: `Ouvi ${base.aluno.nome}.`, acao: "Ocorrencia editada pelo autor" }
    );
    expect(salva?.envolvidos).toEqual(lista.map((e, i) => ({ ...e, cienciaEm: i === 0 ? em : null })));
    const links = await repos.ocorrencias.lerLinksCiencia(id);
    // Quem entrou depois tem o prazo do link contado a partir da entrada.
    expect(links.get(colegas[6]!.id)?.geradoEm).toBe(depois);
    expect((await repos.ocorrencias.findById(id))?.envolvidos.map((e) => e.alunoId)).toEqual(lista.map((e) => e.alunoId));

    // Sai um e a ordem muda: o primeiro da lista passa a ser o alunoId.
    const menor = [lista[1]!, lista[0]!, ...lista.slice(2, 7)];
    const reduzida = await repos.ocorrencias.updateWithHistorico(id, (atual) => ({ ...atual, envolvidos: menor }));
    expect(reduzida?.alunoId).toBe(colegas[0]!.id);
    expect(reduzida?.envolvidos).toHaveLength(7);
    expect(reduzida?.envolvidos[1]).toMatchObject({ alunoId: base.aluno.id, cienciaEm: em });

    const apagar = (aluno: Aluno) =>
      repos.anonimizacao.anonimizar(
        { aluno: { ...aluno, nome: "Aluno anonimizado", matricula: `ANON-${novoId().slice(0, 8)}` }, termos: [aluno.nome, aluno.matricula] },
        (contagem) => ({ ...base.log, id: novoId(), acao: "ALUNO_ANONIMIZADO", metadata: { ...contagem } })
      );
    const primeira = await apagar(base.aluno);
    expect(primeira).toMatchObject({ ocorrencias: 0, historico: 2, outrasOcorrencias: 1 });
    expect((await repos.ocorrencias.findById(id))?.descricao).toBe(`[aluno anonimizado] e ${colegas[0]!.nome} discutiram.`);

    // Quando o ultimo dos envolvidos e apagado, o texto sai inteiro.
    let ultima = primeira;
    for (const colega of colegas.slice(0, 6)) ultima = await apagar(colega);
    expect(ultima.ocorrencias).toBe(1);
    expect((await repos.ocorrencias.findById(id))?.descricao).toMatch(/^\[Texto removido/);
  });

  it("recuperacao de senha: um pedido por pessoa, de uso unico e com prazo; script registra a auditoria", async () => {
    const usuario = novoUsuario();
    await repos.users.create(usuario);
    const hash = () => novoId().replace(/-/g, "").padEnd(64, "a");
    const [primeiro, segundo, vencido] = [hash(), hash(), hash()];
    const expiraEm = new Date(Date.now() + 60_000).toISOString();
    await repos.recuperacaoSenha.guardar({ tokenHash: primeiro, usuarioId: usuario.id, versaoToken: 0, expiraEm });
    await repos.recuperacaoSenha.guardar({ tokenHash: segundo, usuarioId: usuario.id, versaoToken: 2, expiraEm });
    expect(await repos.recuperacaoSenha.consumir(primeiro, new Date())).toBeNull();
    expect(await repos.recuperacaoSenha.consumir(segundo, new Date())).toEqual({
      tokenHash: segundo,
      usuarioId: usuario.id,
      versaoToken: 2,
      expiraEm
    });
    expect(await repos.recuperacaoSenha.consumir(segundo, new Date())).toBeNull();
    await repos.recuperacaoSenha.guardar({ tokenHash: vencido, usuarioId: usuario.id, versaoToken: 0, expiraEm });
    expect(await repos.recuperacaoSenha.consumir(vencido, new Date(Date.now() + 120_000))).toBeNull();

    await redefinirSenhaManual(repos, usuario.email);
    expect((await repos.users.findById(usuario.id))?.precisaTrocarSenha).toBe(true);
    expect((await repos.audit.consultar({ acao: "SENHA_REDEFINIDA_MANUAL", entidadeId: usuario.id }, 1, 1)).total).toBe(1);
  });

  it("grava, le e atualiza pedidos de titulares e incidentes; encerra todas as sessoes", async () => {
    const { usuario, aluno } = await ocorrenciaComHistorico("Aluno Pedido", "Registro para os pedidos da LGPD.");
    const agora = agoraIso();
    const pedido = {
      id: novoId(),
      tipo: "ACESSO" as const,
      alunoId: aluno.id,
      solicitante: "Responsável Çé",
      vinculo: "",
      recebidaEm: "2026-11-01",
      prazoEm: "2026-11-16",
      situacao: "ABERTA" as const,
      resposta: "",
      responsavelId: null,
      concluidaEm: null,
      criadoPorId: usuario.id,
      criadoEm: agora,
      atualizadoEm: agora
    };
    await repos.lgpd.solicitacoes.create(pedido);
    expect(await repos.lgpd.solicitacoes.findById(pedido.id)).toEqual(pedido);
    const atendido = { ...pedido, situacao: "ATENDIDA" as const, resposta: "Feito.", responsavelId: usuario.id, concluidaEm: agora };
    await repos.lgpd.solicitacoes.update(atendido);
    expect((await repos.lgpd.solicitacoes.list()).find((item) => item.id === pedido.id)).toEqual(atendido);

    const incidente = {
      id: novoId(),
      conhecidoEm: "2026-11-20",
      naturezaDados: "Nomes",
      titulares: "Alunos",
      medidasSeguranca: "",
      riscos: "",
      motivoDemora: "",
      medidasMitigacao: "",
      comunicadoAnpdEm: "2026-11-22",
      comunicadoTitularesEm: null,
      comunicadoPor: "",
      criadoPorId: usuario.id,
      criadoEm: agora,
      atualizadoEm: agora
    };
    await repos.lgpd.incidentes.create(incidente);
    expect(await repos.lgpd.incidentes.findById(incidente.id)).toEqual(incidente);

    const linhas = await repos.anonimizacao.anonimizar(
      { aluno: { ...aluno, nome: "Aluno anonimizado", matricula: `ANON-${novoId().slice(0, 8)}` }, termos: [aluno.nome] },
      (contagem) => ({ id: novoId(), usuarioId: usuario.id, acao: "ALUNO_ANONIMIZADO", entidade: "alunos", entidadeId: aluno.id, metadata: { ...contagem }, criadoEm: agora })
    );
    expect(linhas.solicitacoes).toBe(1);
    expect((await repos.lgpd.solicitacoes.findById(pedido.id))?.solicitante).toBe("[removido]");

    const contas = await repos.users.encerrarTodasAsSessoes();
    expect(contas).toBe((await repos.users.list()).length);
    expect((await repos.users.findById(usuario.id))?.versaoToken).toBe(1);
  });

  it("grava e le a versao do token", async () => {
    const usuario = novoUsuario();
    await repos.users.create(usuario);
    await repos.users.update(usuario.id, (atual) => ({ ...atual, versaoToken: atual.versaoToken + 1 }));
    expect((await repos.users.findById(usuario.id))?.versaoToken).toBe(1);
  });
});
