// Executa os casos T01..Tnn contra a API compilada (pnpm --filter @pola/api build antes).
// Uso: node scripts/e2e.mjs <raiz-do-repo> [url-do-postgres]
//      node scripts/e2e.mjs <raiz-do-repo> --url https://ambiente-de-teste   (com E2E_SENHA)
//   sem a URL: banco JSON descartavel; com a URL do banco: ele e recriado (DROP/CREATE),
//   recebe o database/schema.sql e o seed, e a API roda com DATABASE_PROVIDER=postgres.
//   Com --url, os casos rodam contra um ambiente de TESTE ja publicado, com o banco recem-semeado
//   (docs/deploy/ambiente-de-teste.md). Casos que precisam controlar o servidor ficam de fora.
// Resultado em <raiz>/e2e-saida/ (fora do Git). Termina com codigo 1 se algum caso nao for aprovado.
import { spawn, spawnSync, execSync } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";
import tls from "node:tls";
import { readFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { writeFileSync, rmSync } from "node:fs";
import path from "node:path";

const raiz = process.argv[2];
const remoto = process.argv[3] === "--url" ? (process.argv[4] ?? "").replace(/\/$/, "") : null;
const pgUrl = remoto === null ? process.argv[3] : undefined;
if (remoto !== null) {
  const host = remoto ? new URL(remoto).host : "";
  // O roteiro cria contas, alunos e ocorrencias e bloqueia contas: nunca na producao.
  if (!host || host === "polarescolar.vercel.app") throw new Error("Informe --url de um ambiente de teste (nunca a producao).");
  if (!process.env.E2E_SENHA) throw new Error("Defina E2E_SENHA com a senha das contas do seed do ambiente de teste.");
}
const saida = path.join(raiz, "e2e-saida");
mkdirSync(saida, { recursive: true });
const banco = path.join(saida, "e2e-db.json");
rmSync(banco, { force: true });
const senhaSeed = remoto === null ? "Seed-" + randomBytes(9).toString("hex") : process.env.E2E_SENHA;
const PORTA = 3555;
if (pgUrl) {
  const { Client } = createRequire(path.join(raiz, "apps/api/package.json"))("pg");
  const u = new URL(pgUrl); const nomeDb = u.pathname.slice(1); u.pathname = "/postgres";
  const adm = new Client({ connectionString: u.toString() }); await adm.connect();
  await adm.query(`DROP DATABASE IF EXISTS ${nomeDb} WITH (FORCE)`); await adm.query(`CREATE DATABASE ${nomeDb}`); await adm.end();
  const c = new Client({ connectionString: pgUrl }); await c.connect();
  await c.query(readFileSync(path.join(raiz, "database/schema.sql"), "utf8")); await c.end();
}
const env = {
  ...process.env, NODE_ENV: "development", PORT: String(PORTA), DATABASE_PROVIDER: pgUrl ? "postgres" : "json",
  DATABASE_URL: pgUrl ?? "", DATABASE_SSL: "false",
  DATABASE_JSON_PATH: banco, SEED_SENHA_PADRAO: senhaSeed, JWT_SECRET: randomBytes(32).toString("hex"),
  SMTP_HOST: "", BOOTSTRAP_ADMIN_PASSWORD: "", APP_URL: "http://localhost:5173", CORS_ORIGIN: "http://localhost:5173"
};
if (remoto === null) {
  const seed = spawnSync("pnpm --dir apps/api exec tsx ../../database/seed.ts", { cwd: raiz, env, shell: true, encoding: "utf8" });
  if (seed.status !== 0) throw new Error("seed falhou: " + seed.stderr);
}

let servidor;
const base = remoto === null ? `http://127.0.0.1:${PORTA}/api` : `${remoto}/api`;
async function subir(extra = {}) {
  if (remoto !== null) {
    if ((await fetch(base + "/health")).ok) return;
    throw new Error("Ambiente de teste fora do ar: " + base);
  }
  servidor = spawn(process.execPath, ["dist/server.js"], { cwd: path.join(raiz, "apps/api"), env: { ...env, ...extra }, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + "/health")).ok) return; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error("API nao subiu");
}
const descer = () => (servidor ? new Promise(r => { servidor.once("exit", r); servidor.kill(); }) : Promise.resolve());

async function api(metodo, rota, { token, body } = {}) {
  const r = await fetch(base + rota, {
    method: metodo,
    headers: { ...(body && { "Content-Type": "application/json" }), ...(token && { Cookie: token }) },
    body: body && JSON.stringify(body)
  });
  let json = null;
  try { json = await r.json(); } catch {}
  const cookies = r.headers.getSetCookie();
  const sessao = cookies.find(c => /^polar_sessao=[^;]/.test(c));
  return { s: r.status, j: json, code: json?.error?.code, token: sessao?.split(";")[0], cookie: sessao ?? "" };
}
const entrar = (email, senha) => api("POST", "/auth/login", { body: { email, senha } });

const casos = [];
// Precisam reiniciar a API ou apontar o envio de e-mail para um servidor local.
const SO_LOCAL = new Set(["T10", "T42", "T47"]);
async function caso(id, requisitos, nome, passos, esperado, fn) {
  if (remoto !== null && SO_LOCAL.has(id)) {
    casos.push({ id, requisitos, nome, passos, esperado, obtido: "Exige controlar o servidor.", situacao: "Não executado" });
    return;
  }
  try {
    const { ok, obtido } = await fn();
    casos.push({ id, requisitos, nome, passos, esperado, obtido, situacao: ok ? "Aprovado" : "Reprovado" });
  } catch (e) {
    casos.push({ id, requisitos, nome, passos, esperado, obtido: "Erro na execução: " + e.message, situacao: "Erro" });
  }
}

await subir();
const t = {};
const contas = { PROF: "professor@escola.polar", COORD: "coordenacao@escola.polar", DIR: "direcao@escola.polar", ADM: "adm@escola.polar" };

await caso("T01", "RF01", "Login válido dos quatro perfis", "Entrar com a credencial correta de professor, coordenação, direção e administração.", "200 com a sessão em cookie HttpOnly e SameSite=Strict; resposta sem o token e sem o resumo (hash) da senha.", async () => {
  const r = [];
  for (const [k, email] of Object.entries(contas)) {
    const x = await entrar(email, senhaSeed);
    t[k] = x.token;
    const protegido = /HttpOnly/.test(x.cookie) && /SameSite=Strict/.test(x.cookie) && !x.j?.token;
    r.push([k, x.s, !!x.token && protegido, /senhaHash/i.test(JSON.stringify(x.j))]);
  }
  return { ok: r.every(([, s, tk, h]) => s === 200 && tk && !h), obtido: r.map(([k, s, , h]) => `${k}: ${s}${h ? " (hash exposto)" : ""}`).join("; ") + "; nenhum hash na resposta: " + (r.every(x => !x[3]) ? "sim" : "não") };
});

const sufixo44 = randomBytes(3).toString("hex");
const alunos = (await api("GET", "/alunos", { token: t.PROF })).j.data;
const aluno = alunos.find(a => a.ativo);
const nova = (token, extra = {}) => api("POST", "/ocorrencias", { token, body: { alunoId: aluno.id, categoria: "Atraso", prioridade: "BAIXA", bimestre: 4, descricao: "Registro de teste " + randomBytes(4).toString("hex"), ...extra } });
const status = (token, id, s, observacao) => api("PATCH", `/ocorrencias/${id}/status`, { token, body: { status: s, ...(observacao && { observacao }) } });
const historico = async (id, token = t.COORD) => (await api("GET", `/ocorrencias/${id}/historico`, { token })).j.data;
const total = async () => (await api("GET", "/ocorrencias", { token: t.ADM })).j.data.length;

// segundo professor, criado pela administracao
const email2 = "professor.teste2@escola.polar";
const criado = await api("POST", "/usuarios", { token: t.ADM, body: { nome: "Professor Teste Dois", email: email2, papel: "PROFESSOR" } });
const provisoria = criado.j.senhaTemporaria;
const primeiro = await entrar(email2, provisoria);

await caso("T17", "RF03 RN12", "Troca obrigatória da senha provisória", "Administração cria uma conta sem senha; a pessoa entra com a provisória e tenta consultar ocorrências antes e depois de trocar.", "Criação 201 com senha provisória; 403 TROCA_SENHA_OBRIGATORIA antes da troca; 200 depois.", async () => {
  const antes = await api("GET", "/ocorrencias", { token: primeiro.token });
  const troca = await api("POST", "/auth/alterar-senha", { token: primeiro.token, body: { senhaAtual: provisoria, novaSenha: senhaSeed } });
  t.PROF2 = troca.token;
  const depois = await api("GET", "/ocorrencias", { token: t.PROF2 });
  return { ok: criado.s === 201 && !!provisoria && antes.s === 403 && antes.code === "TROCA_SENHA_OBRIGATORIA" && troca.s === 200 && depois.s === 200, obtido: `criação ${criado.s}; antes ${antes.s} ${antes.code}; troca ${troca.s}; depois ${depois.s}` };
});

let o1;
await caso("T03", "RF04 RN01 RN02", "Registro completo de ocorrência", "Professor registra com aluno, categoria, prioridade, bimestre e descrição.", "201; status REGISTRADA; autor e data definidos pelo servidor; histórico com 1 entrada.", async () => {
  const x = await nova(t.PROF, { local: "Sala 3", criadoPorId: "forjado", status: "ENCERRADA" });
  o1 = x.j.data;
  const h = await historico(o1.id);
  return { ok: x.s === 201 && o1.status === "REGISTRADA" && o1.criadoPorId !== "forjado" && !!o1.criadoEm && h.length === 1, obtido: `${x.s}; status ${o1.status}; autor e status forjados no envio foram ignorados; histórico com ${h.length} entrada` };
});

await caso("T04", "RF04 RN03", "Registro incompleto", "Omitir o aluno; depois enviar descrição com 9 caracteres.", "400 nos dois; nada gravado.", async () => {
  const n = await total();
  const a = await api("POST", "/ocorrencias", { token: t.PROF, body: { categoria: "Atraso", prioridade: "BAIXA", bimestre: 4, descricao: "Descrição válida de teste" } });
  const b = await nova(t.PROF, { descricao: "123456789" });
  const m = await total();
  return { ok: a.s === 400 && b.s === 400 && n === m, obtido: `sem aluno ${a.s}; 9 caracteres ${b.s}; total antes ${n}, depois ${m}` };
});

await caso("T05", "RF07 RN05", "Professor tenta alterar o status", "Professor envia PATCH /status.", "403; status inalterado.", async () => {
  const x = await status(t.PROF, o1.id, "EM_ANALISE");
  const o = (await api("GET", `/ocorrencias/${o1.id}`, { token: t.PROF })).j.data;
  return { ok: x.s === 403 && o.status === "REGISTRADA", obtido: `${x.s}; status ${o.status}` };
});

await caso("T11", "RF06 RN04", "Professor não vê ocorrência de colega", "O segundo professor lista as ocorrências e tenta abrir a do primeiro e o histórico dela.", "Não aparece na lista; 403 no detalhe e no histórico.", async () => {
  const l = (await api("GET", "/ocorrencias", { token: t.PROF2 })).j.data;
  const d = await api("GET", `/ocorrencias/${o1.id}`, { token: t.PROF2 });
  const h = await api("GET", `/ocorrencias/${o1.id}/historico`, { token: t.PROF2 });
  return { ok: !l.some(o => o.id === o1.id) && d.s === 403 && h.s === 403, obtido: `na lista: ${l.some(o => o.id === o1.id) ? "aparece" : "não aparece"}; detalhe ${d.s}; histórico ${h.s}` };
});

await caso("T12", "RNF07", "Acentuação em português", "Registrar categoria \"Não fez atividade\" com ã, ç, é, ô na descrição e reler.", "201; texto devolvido idêntico ao enviado.", async () => {
  const texto = "Não fez a lição: atenção, ação, é, ô, ú, à e ç " + randomBytes(3).toString("hex");
  const x = await nova(t.PROF, { categoria: "Não fez atividade", descricao: texto });
  const o = (await api("GET", `/ocorrencias/${x.j.data.id}`, { token: t.COORD })).j.data;
  return { ok: x.s === 201 && o.descricao === texto && o.categoria === "Não fez atividade", obtido: `${x.s}; texto relido ${o.descricao === texto ? "idêntico" : "diferente"}; categoria "${o.categoria}"` };
});

await caso("T13", "RF05 RN06", "Edição pelo autor em REGISTRADA", "Autor altera a descrição.", "200; histórico ganha \"Ocorrencia editada pelo autor\".", async () => {
  const x = await api("PATCH", `/ocorrencias/${o1.id}`, { token: t.PROF, body: { descricao: "Descrição corrigida pelo próprio autor." } });
  const h = await historico(o1.id);
  return { ok: x.s === 200 && h.some(e => e.acao === "Ocorrencia editada pelo autor"), obtido: `${x.s}; histórico com ${h.length} entradas, última: "${h.map(e => e.acao).find(a => a.includes("editada")) ?? "-"}"` };
});

await caso("T14", "RF05 RN06", "Edição por outra pessoa", "A administração e o segundo professor tentam editar.", "403 nos dois.", async () => {
  const a = await api("PATCH", `/ocorrencias/${o1.id}`, { token: t.ADM, body: { descricao: "Alteração indevida de terceiro." } });
  const b = await api("PATCH", `/ocorrencias/${o1.id}`, { token: t.PROF2, body: { descricao: "Alteração indevida de terceiro." } });
  return { ok: a.s === 403 && b.s === 403, obtido: `administração ${a.s}; outro professor ${b.s}` };
});

await caso("T07", "RF07 RN07", "Pular etapa", "Coordenação tenta passar de REGISTRADA direto para RESOLVIDA e para ENCERRADA.", "409 nos dois; nada gravado.", async () => {
  const n = (await historico(o1.id)).length;
  const a = await status(t.COORD, o1.id, "RESOLVIDA");
  const b = await status(t.COORD, o1.id, "ENCERRADA");
  const m = (await historico(o1.id)).length;
  return { ok: a.s === 409 && b.s === 409 && n === m, obtido: `para RESOLVIDA ${a.s}; para ENCERRADA ${b.s}; histórico inalterado: ${n === m ? "sim" : "não"}` };
});

await caso("T06", "RF07 RN05", "Análise e resolução pela coordenação", "Coordenação passa para EM_ANALISE e depois RESOLVIDA com observação.", "200 nos dois; histórico registra autor e observação.", async () => {
  const a = await status(t.COORD, o1.id, "EM_ANALISE");
  const trava = await api("PATCH", `/ocorrencias/${o1.id}`, { token: t.PROF, body: { descricao: "Edição fora do prazo permitido." } });
  const b = await status(t.COORD, o1.id, "RESOLVIDA", "Conversa feita com o aluno.");
  const h = await historico(o1.id);
  const ult = h.find(e => e.observacao === "Conversa feita com o aluno.");
  return { ok: a.s === 200 && b.s === 200 && !!ult?.usuarioId && trava.s === 409, obtido: `análise ${a.s}; autor tenta editar em análise ${trava.s}; resolução ${b.s}; observação e autor no histórico: ${ult?.usuarioId ? "sim" : "não"}` };
});

await caso("T18", "RF08 RN08", "Devolução pela direção", "Direção devolve a ocorrência RESOLVIDA sem motivo, depois com motivo; coordenação tenta devolver outra vez; coordenação resolve de novo.", "400 sem motivo; 200 com motivo; coordenação não devolve (403); fluxo retoma.", async () => {
  const a = await status(t.DIR, o1.id, "EM_ANALISE");
  const c = await status(t.COORD, o1.id, "EM_ANALISE", "Tentativa da coordenação.");
  const b = await status(t.DIR, o1.id, "EM_ANALISE", "Faltou ouvir o responsável.");
  const d = await status(t.COORD, o1.id, "RESOLVIDA", "Responsável ouvido.");
  return { ok: a.s === 400 && c.s === 403 && b.s === 200 && d.s === 200, obtido: `sem motivo ${a.s}; pela coordenação ${c.s}; com motivo ${b.s}; nova resolução ${d.s}` };
});

await caso("T08", "RF09 RN09", "Encerramento pela direção", "Coordenação tenta encerrar; direção encerra; depois tentam alterar status e texto.", "Coordenação 403; direção 200; alterações posteriores 409.", async () => {
  const a = await status(t.COORD, o1.id, "ENCERRADA");
  const b = await status(t.DIR, o1.id, "ENCERRADA", "Encerrada pela direção.");
  const c = await status(t.DIR, o1.id, "EM_ANALISE", "Reabrir.");
  const d = await api("PATCH", `/ocorrencias/${o1.id}`, { token: t.PROF, body: { descricao: "Tentativa após encerramento." } });
  return { ok: a.s === 403 && b.s === 200 && c.s === 409 && d.s === 409, obtido: `coordenação ${a.s}; direção ${b.s}; reabrir ${c.s}; editar ${d.s}` };
});

await caso("T15", "RF10 RN10", "Alterar o histórico", "Enviar PUT e PATCH sobre uma entrada do histórico.", "405 nos dois.", async () => {
  const h = await historico(o1.id);
  const a = await api("PUT", `/ocorrencias/${o1.id}/historico/${h[0].id}`, { token: t.ADM, body: { acao: "x" } });
  const b = await api("PATCH", `/ocorrencias/${o1.id}/historico/${h[0].id}`, { token: t.ADM, body: { acao: "x" } });
  return { ok: a.s === 405 && b.s === 405, obtido: `PUT ${a.s}; PATCH ${b.s}` };
});

await caso("T09", "RNF01", "Acesso sem autenticação", "Chamar a lista de ocorrências sem token e com token falso.", "401 nos dois.", async () => {
  const a = await api("GET", "/ocorrencias");
  const b = await api("GET", "/ocorrencias", { token: "polar_sessao=token.falso.aqui" });
  return { ok: a.s === 401 && b.s === 401, obtido: `sem token ${a.s}; token falso ${b.s}` };
});

await caso("T16", "RNF08", "Duas sessões ao mesmo tempo", "Professor e coordenação fazem pedidos simultâneos; depois as duas sessões consultam de novo.", "As duas continuam válidas.", async () => {
  const r = await Promise.all([api("GET", "/ocorrencias", { token: t.PROF }), api("GET", "/ocorrencias", { token: t.COORD }), nova(t.PROF), api("GET", "/dashboard", { token: t.COORD })]);
  const a = await api("GET", "/auth/me", { token: t.PROF });
  const b = await api("GET", "/auth/me", { token: t.COORD });
  return { ok: r.map(x => x.s).join() === "200,200,201,200" && a.s === 200 && b.s === 200, obtido: `pedidos ${r.map(x => x.s).join(", ")}; sessões depois: professor ${a.s}, coordenação ${b.s}` };
});

await caso("T19", "RN11", "Registro repetido", "Enviar duas vezes a mesma ocorrência em menos de 5 minutos.", "Segunda tentativa recusada com 409.", async () => {
  const corpo = { descricao: "Mesma descrição enviada duas vezes seguidas." };
  const a = await nova(t.PROF, corpo);
  const b = await nova(t.PROF, corpo);
  return { ok: a.s === 201 && b.s === 409, obtido: `primeira ${a.s}; segunda ${b.s}` };
});

await caso("T20", "RF04 RN13", "Categoria fora da lista", "Registrar com categoria inventada.", "400.", async () => {
  const a = await nova(t.PROF, { categoria: "Categoria inventada" });
  return { ok: a.s === 400, obtido: `${a.s}` };
});

await caso("T21", "RF13", "Encaminhamento sem servidor de e-mail", "Consultar os avisos de uma ocorrência nova, com o envio desligado.", "Avisos registrados como NAO_ENVIADO; registro da ocorrência não falha.", async () => {
  const a = await nova(t.PROF);
  const n = (await api("GET", `/ocorrencias/${a.j.data.id}/notificacoes`, { token: t.COORD })).j.data;
  return { ok: a.s === 201 && n.length >= 3 && n.every(x => x.resultado === "NAO_ENVIADO"), obtido: n.map(x => `${x.destinatario}: ${x.resultado}`).join("; ") };
});

await caso("T22", "RF14 RN14", "Ciência do responsável por link", "Abrir o link sem login, confirmar, conferir os campos expostos e tentar um link adulterado.", "200 sem login; resposta sem a descrição; data de ciência gravada; link adulterado 404.", async () => {
  const a = await nova(t.PROF);
  const c = (await api("GET", `/ocorrencias/${a.j.data.id}/ciencia`, { token: t.COORD })).j.data;
  const ver = await api("GET", c.caminho);
  const conf = await api("POST", c.caminho);
  const ruim = await api("GET", c.caminho.slice(0, -4) + "AAAA");
  const campos = Object.keys(ver.j?.data ?? {});
  return { ok: ver.s === 200 && conf.s === 200 && !!conf.j.data.cienciaEm && !campos.includes("descricao") && ruim.s === 404, obtido: `abrir ${ver.s}; campos: ${campos.join(", ")}; confirmar ${conf.s}; data gravada: ${conf.j?.data?.cienciaEm ? "sim" : "não"}; adulterado ${ruim.s}` };
});

await caso("T23", "RF15 RN15", "Redefinição de senha pela direção", "Direção redefine a senha de um professor, tenta redefinir a da administração e a própria; coordenação tenta redefinir.", "Professor 200 com senha provisória; demais 403.", async () => {
  const u = (await api("GET", "/usuarios", { token: t.ADM })).j.data;
  const id = e => u.find(x => x.email === e).id;
  const a = await api("POST", `/usuarios/${id(email2)}/redefinir-senha`, { token: t.DIR });
  const b = await api("POST", `/usuarios/${id(contas.ADM)}/redefinir-senha`, { token: t.DIR });
  const c = await api("POST", `/usuarios/${id(contas.DIR)}/redefinir-senha`, { token: t.DIR });
  const d = await api("POST", `/usuarios/${id(email2)}/redefinir-senha`, { token: t.COORD });
  return { ok: a.s === 200 && !!a.j.senhaTemporaria && b.s === 403 && c.s === 403 && d.s === 403, obtido: `professor ${a.s}; administração ${b.s}; própria ${c.s}; pela coordenação ${d.s}` };
});

await caso("T24", "RNF02 RN12", "Política de senha", "Tentar definir uma senha de 7 caracteres.", "400.", async () => {
  const a = await api("POST", "/auth/alterar-senha", { token: t.PROF, body: { senhaAtual: senhaSeed, novaSenha: "1234567" } });
  return { ok: a.s === 400, obtido: `${a.s}` };
});

await caso("T25", "RF16 RF17 RN16", "Permissões de administração e relatórios", "Professor pede relatórios, auditoria e cria usuário; coordenação pede relatórios e auditoria; administração pede auditoria.", "Professor 403; coordenação 200 em relatórios e 403 em auditoria; administração 200.", async () => {
  const a = await api("GET", "/relatorios/ocorrencias", { token: t.PROF });
  const b = await api("GET", "/auditoria", { token: t.PROF });
  const c = await api("POST", "/usuarios", { token: t.PROF, body: { nome: "Indevido", email: "indevido@escola.polar", papel: "ADM" } });
  const d = await api("GET", "/relatorios/ocorrencias", { token: t.COORD });
  const e = await api("GET", "/auditoria", { token: t.COORD });
  const f = await api("GET", "/auditoria", { token: t.ADM });
  return { ok: a.s === 403 && b.s === 403 && c.s === 403 && d.s === 200 && e.s === 403 && f.s === 200, obtido: `professor: relatórios ${a.s}, auditoria ${b.s}, criar usuário ${c.s}; coordenação: relatórios ${d.s}, auditoria ${e.s}; administração: auditoria ${f.s}` };
});

await caso("T26", "RF18 RN17", "Apagar dados pessoais (LGPD)", "Criar aluno com responsável e ocorrência com observação no histórico; tentar apagar com o aluno ativo; desativar; apagar; reler.", "409 com aluno ativo; depois nome, e-mail do responsável, texto e observação do histórico removidos, e a ocorrência continua nos números.", async () => {
  const novoAluno = await api("POST", "/alunos", { token: t.ADM, body: { nome: "Aluno Fictício LGPD", matricula: "TESTE-LGPD-1", turmaId: aluno.turmaId, responsavelEmail: "responsavel.lgpd@exemplo.com" } });
  const id = novoAluno.j.data.id;
  const o = await nova(t.PROF, { alunoId: id, testemunhas: "Colega fictício" });
  await status(t.COORD, o.j.data.id, "EM_ANALISE", "Conversa com a família do Aluno Fictício LGPD.");
  const a = await api("POST", `/alunos/${id}/anonimizar`, { token: t.ADM });
  await api("DELETE", `/alunos/${id}`, { token: t.ADM });
  const b = await api("POST", `/alunos/${id}/anonimizar`, { token: t.ADM });
  const al = (await api("GET", `/alunos/${id}`, { token: t.ADM })).j.data;
  const oc = (await api("GET", `/ocorrencias/${o.j.data.id}`, { token: t.ADM })).j.data;
  const obs = (await historico(o.j.data.id, t.ADM)).map(h => h.observacao).filter(Boolean);
  const semObs = obs.length === 1 && obs[0].startsWith("[Texto removido");
  return { ok: a.s === 409 && b.s === 200 && al.nome === "Aluno anonimizado" && al.responsavelEmail === "" && oc.descricao.startsWith("[Texto removido") && oc.testemunhas === "" && semObs, obtido: `ativo ${a.s}; após desativar ${b.s}; nome "${al.nome}"; e-mail do responsável ${al.responsavelEmail ? "mantido" : "apagado"}; texto da ocorrência removido; observação do histórico ${semObs ? "removida" : "mantida"}; categoria "${oc.categoria}" preservada` };
});

await caso("T27", "RF12", "Histórico por aluno", "Coordenação consulta o relatório de um aluno com ocorrências.", "200 com as ocorrências do aluno.", async () => {
  const a = await api("GET", `/relatorios/alunos/${aluno.id}`, { token: t.COORD });
  return { ok: a.s === 200, obtido: `${a.s}` };
});

await caso("T10", "RNF05", "Persistência após reiniciar a API", "Encerrar o processo da API, iniciar de novo e reler a ocorrência e o histórico.", "Ocorrência e histórico continuam iguais.", async () => {
  const antes = await historico(o1.id);
  await descer();
  await subir();
  const c = (await entrar(contas.COORD, senhaSeed)).token;
  const o = (await api("GET", `/ocorrencias/${o1.id}`, { token: c })).j.data;
  const depois = await historico(o1.id, c);
  return { ok: o.status === "ENCERRADA" && depois.length === antes.length, obtido: `status ${o.status}; histórico ${antes.length} antes e ${depois.length} depois (${pgUrl ? "PostgreSQL" : "banco em arquivo"})` };
});

await caso("T02", "RF02 RN18", "Login inválido e bloqueio", "Errar a senha 5 vezes e então tentar com a senha correta; comparar com um e-mail que não existe.", "401 com mensagem genérica nas 5 vezes; depois 423 mesmo com a senha correta.", async () => {
  const a = await api("POST", "/usuarios", { token: (await entrar(contas.ADM, senhaSeed)).token, body: { nome: "Conta Bloqueio", email: "bloqueio@escola.polar", papel: "PROFESSOR", senha: senhaSeed } });
  const r = [];
  let msg;
  for (let i = 0; i < 5; i++) { const x = await entrar("bloqueio@escola.polar", "senha-errada-123"); r.push(x.s); msg = x.j?.error?.message; }
  const b = await entrar("bloqueio@escola.polar", senhaSeed);
  const c = await entrar("naoexiste@escola.polar", "senha-errada-123");
  return { ok: a.s === 201 && r.every(s => s === 401) && b.s === 423 && c.j.error.message === msg, obtido: `tentativas ${r.join(", ")}; senha correta depois ${b.s}; e-mail inexistente ${c.s} com a mesma mensagem` };
});

// ---------- casos acrescentados em 27/11/2026 (requisitos que não tinham caso ponta a ponta) ----------
t.ADM = (await entrar(contas.ADM, senhaSeed)).token;
t.PROF = (await entrar(contas.PROF, senhaSeed)).token;
t.COORD = (await entrar(contas.COORD, senhaSeed)).token;
t.DIR = (await entrar(contas.DIR, senhaSeed)).token;
const sufixo = randomBytes(3).toString("hex");

await caso("T28", "RF11 RN23 RF17", "Moderação de linguagem", "Professor registra descrição com termo da lista; depois confirma o texto; a administração consulta a auditoria.", "422 CONTEUDO_INADEQUADO com sugestão; 201 ao confirmar; confirmação anotada na auditoria.", async () => {
  const texto = "O aluno chamou o colega de babaca durante a aula " + sufixo;
  const a = await nova(t.PROF, { descricao: texto });
  const b = await nova(t.PROF, { descricao: texto, confirmarModeracao: true });
  const aud = await api("GET", "/auditoria", { token: t.ADM });
  const anotada = JSON.stringify(aud.j).includes("moderacaoConfirmada");
  return { ok: a.s === 422 && a.code === "CONTEUDO_INADEQUADO" && !!a.j?.error?.details?.sugestao && b.s === 201 && aud.s === 200 && anotada, obtido: `sem confirmar ${a.s} ${a.code}, sugestão ${a.j?.error?.details?.sugestao ? "presente" : "ausente"}; confirmado ${b.s}; auditoria ${aud.s}, confirmação anotada: ${anotada ? "sim" : "não"}` };
});

await caso("T29", "RF16 RN16", "Relatórios com filtros", "Coordenação e direção pedem o relatório filtrado por turma, bimestre e período; depois um bimestre inexistente.", "200 com filtros válidos; 400 com bimestre 5.", async () => {
  const q = `?turmaId=${aluno.turmaId}&bimestre=4&dataInicio=2026-01-01&dataFim=2026-12-31`;
  const a = await api("GET", "/relatorios/ocorrencias" + q, { token: t.COORD });
  const b = await api("GET", "/relatorios/ocorrencias" + q, { token: t.DIR });
  const c = await api("GET", "/relatorios/ocorrencias?bimestre=5", { token: t.COORD });
  return { ok: a.s === 200 && b.s === 200 && c.s === 400, obtido: `coordenação ${a.s}; direção ${b.s}; bimestre 5 ${c.s}` };
});

await caso("T30", "RF19 RN20 RN21", "Cadastro e desativação de usuário", "Administração cria um usuário, tenta repetir o e-mail, desativa a conta e a pessoa tenta entrar.", "201; e-mail repetido 409; desativação 200; login recusado; sessão aberta antes da desativação recusada com 401.", async () => {
  const email = `desativar-${sufixo}@escola.polar`;
  const a = await api("POST", "/usuarios", { token: t.ADM, body: { nome: "Conta Desativar", email, papel: "PROFESSOR", senha: senhaSeed } });
  const provisorio = (await entrar(email, senhaSeed)).token;
  const novaSenhaT30 = "Nova-" + randomBytes(6).toString("hex");
  const tokenAntes = (await api("POST", "/auth/alterar-senha", { token: provisorio, body: { senhaAtual: senhaSeed, novaSenha: novaSenhaT30 } })).token;
  const b = await api("POST", "/usuarios", { token: t.ADM, body: { nome: "Conta Repetida", email, papel: "PROFESSOR" } });
  const c = await api("PATCH", `/usuarios/${a.j.data.id}`, { token: t.ADM, body: { ativo: false } });
  const d = await entrar(email, novaSenhaT30);
  const e = await api("GET", "/ocorrencias", { token: tokenAntes });
  return { ok: a.s === 201 && b.s === 409 && c.s === 200 && d.s >= 400 && !d.token && !!tokenAntes && e.s === 401, obtido: `criação ${a.s}; e-mail repetido ${b.s}; desativação ${c.s}; novo login ${d.s}; sessão anterior à desativação ${e.s} ${e.code ?? ""}` };
});

let turmaNova;
await caso("T31", "RF20", "Turmas e virada do ano letivo", "Administração cadastra uma turma de 2026 com um aluno e copia a turma para 2027, com novo nome, levando o aluno.", "201 nos dois; a turma de 2027 existe e o histórico de turmas do aluno mostra os dois anos.", async () => {
  const a = await api("POST", "/turmas", { token: t.ADM, body: { nome: `3º Teste ${sufixo}`, anoLetivo: 2026, turno: "Integral" } });
  turmaNova = a.j.data;
  const al = await api("POST", "/alunos", { token: t.ADM, body: { nome: "Aluno Virada Teste", matricula: `VIRADA-${sufixo}`, turmaId: turmaNova.id } });
  const b = await api("POST", "/turmas/copiar-ano", { token: t.ADM, body: { anoOrigem: 2026, anoDestino: 2027, turmas: [{ origemId: turmaNova.id, nome: `3º Teste ${sufixo} (2027)`, turno: "Integral", alunos: [al.j.data.id] }] } });
  const lista = (await api("GET", "/turmas", { token: t.ADM })).j.data;
  const hist = (await api("GET", `/alunos/${al.j.data.id}/historico-turmas`, { token: t.ADM })).j.data;
  const anos = [...new Set(hist.map(h => h.anoLetivo ?? h.ano))].sort();
  const existe = lista.some(x => x.anoLetivo === 2027 && x.nome === `3º Teste ${sufixo} (2027)`);
  return { ok: a.s === 201 && al.s === 201 && b.s === 201 && existe && anos.includes(2026) && anos.includes(2027), obtido: `turma ${a.s}; aluno ${al.s}; cópia ${b.s}${b.s >= 400 ? " " + b.code + " " + b.j?.error?.message : ""}; turma de 2027 na lista: ${existe ? "sim" : "não"}; anos no histórico do aluno: ${anos.join(" e ")}` };
});

await caso("T32", "RF21 RN21", "Cadastro de aluno com responsável", "Administração cadastra aluno com nome, contato e e-mail do responsável; repete a matrícula; professor tenta cadastrar.", "201 com os dados do responsável; matrícula repetida 409; professor 403.", async () => {
  const corpo = { nome: "Aluna Cadastro Teste", matricula: `CAD-${sufixo}`, turmaId: aluno.turmaId, responsavelNome: "Responsável Teste", responsavelContato: "(11) 90000-0000", responsavelEmail: "responsavel.teste@exemplo.com" };
  const a = await api("POST", "/alunos", { token: t.ADM, body: corpo });
  const b = await api("POST", "/alunos", { token: t.ADM, body: { ...corpo, nome: "Outro Nome" } });
  const c = await api("POST", "/alunos", { token: t.PROF, body: { ...corpo, matricula: `CAD2-${sufixo}` } });
  return { ok: a.s === 201 && a.j.data.responsavelEmail === corpo.responsavelEmail && b.s === 409 && c.s === 403, obtido: `cadastro ${a.s}, e-mail do responsável gravado: ${a.j?.data?.responsavelEmail ? "sim" : "não"}; matrícula repetida ${b.s}; professor ${c.s}` };
});

await caso("T33", "RN19", "Ocorrência para aluno inativo ou sem turma", "Professor tenta registrar para um aluno desativado e para um aluno sem turma.", "Os dois registros recusados; nada gravado.", async () => {
  const n = await total();
  const inativo = await api("POST", "/alunos", { token: t.ADM, body: { nome: "Aluno Inativo Teste", matricula: `INAT-${sufixo}`, turmaId: aluno.turmaId } });
  await api("DELETE", `/alunos/${inativo.j.data.id}`, { token: t.ADM });
  const semTurma = await api("POST", "/alunos", { token: t.ADM, body: { nome: "Aluno Sem Turma", matricula: `SEMT-${sufixo}` } });
  const a = await nova(t.PROF, { alunoId: inativo.j.data.id });
  const b = semTurma.s === 201 ? await nova(t.PROF, { alunoId: semTurma.j.data.id }) : { s: "cadastro sem turma recusado (" + semTurma.s + ")" };
  const m = await total();
  const recusado = x => typeof x.s === "string" || (x.s >= 400 && x.s < 500);
  return { ok: recusado(a) && recusado(b) && n === m, obtido: `aluno inativo ${a.s}; aluno sem turma ${b.s}; total antes ${n}, depois ${m}` };
});

await caso("T34", "RF22", "Painel e movimentações por perfil", "Os quatro perfis abrem o painel e as movimentações recentes.", "200 para todos.", async () => {
  const r = [];
  for (const k of ["PROF", "COORD", "DIR", "ADM"]) r.push([k, (await api("GET", "/dashboard", { token: t[k] })).s, (await api("GET", "/dashboard/movimentacoes-recentes", { token: t[k] })).s]);
  return { ok: r.every(([, a, b]) => a === 200 && b === 200), obtido: r.map(([k, a, b]) => `${k}: painel ${a}, movimentações ${b}`).join("; ") };
});

await caso("T35", "RF24", "Configurações da escola", "Administração altera o nome da escola e os cursos técnicos; coordenação tenta alterar.", "200 e nome relido; coordenação 403.", async () => {
  const a = await api("PUT", "/escola", { token: t.ADM, body: { nome: "Escola Estadual PEI Orígenes Lessa" } });
  const b = await api("PUT", "/escola/cursos-tecnicos", { token: t.ADM, body: { oferece: true, serieInicial: 1, serieFinal: 3, cursos: ["Desenvolvimento de Sistemas"] } });
  const c = (await api("GET", "/escola", { token: t.PROF })).j?.data;
  const d = await api("PUT", "/escola", { token: t.COORD, body: { nome: "Nome indevido" } });
  return { ok: a.s === 200 && b.s === 200 && JSON.stringify(c).includes("Orígenes Lessa") && d.s === 403, obtido: `nome ${a.s}; cursos ${b.s}; nome relido: ${JSON.stringify(c).includes("Orígenes Lessa") ? "sim" : "não"}; coordenação ${d.s}` };
});

await caso("T36", "RF25", "Notas e faltas fora do sistema", "Professor, coordenação e ADM chamam as antigas rotas de notas e de faltas, para lançar e para consultar.", "404 em todas: o sistema não lança nem mostra notas e faltas.", async () => {
  const respostas = [];
  for (const perfil of ["PROF", "COORD", "ADM"]) {
    for (const recurso of ["notas", "faltas"]) {
      respostas.push(await api("POST", `/${recurso}`, { token: t[perfil], body: { alunoId: aluno.id, data: "2026-11-20" } }));
      respostas.push(await api("GET", `/${recurso}/alunos/${aluno.id}`, { token: t[perfil] }));
    }
  }
  const codigos = [...new Set(respostas.map((r) => r.s))];
  return { ok: respostas.every((r) => r.s === 404), obtido: `${respostas.length} chamadas; respostas: ${codigos.join(", ")}` };
});

await caso("T37", "RF26", "Perfil e avatar", "Professor escolhe usar as iniciais como avatar e relê os próprios dados.", "200 e avatar gravado.", async () => {
  const a = await api("PATCH", "/auth/avatar", { token: t.PROF, body: { tipo: "iniciais" } });
  const b = await api("GET", "/auth/me", { token: t.PROF });
  return { ok: a.s === 200 && b.s === 200, obtido: `avatar ${a.s}; dados do usuário ${b.s}` };
});

await caso("T38", "RNF10", "Validade da sessão", "Ler o prazo gravado no token de acesso emitido no login.", "Prazo de 8 horas (28.800 segundos).", async () => {
  const p = JSON.parse(Buffer.from(t.PROF.split("=")[1].split(".")[1], "base64url").toString());
  return { ok: p.exp - p.iat === 28800, obtido: `exp − iat = ${p.exp - p.iat} segundos` };
});

await caso("T39", "RNF16 RNF01", "Formato padronizado dos erros", "Provocar erro de validação, de permissão, de recurso inexistente e de rota protegida sem login.", "Todas as respostas com código HTTP, identificador e mensagem.", async () => {
  const r = [await nova(t.PROF, { descricao: "curta" }), await api("GET", "/auditoria", { token: t.PROF }), await api("GET", "/ocorrencias/00000000-0000-0000-0000-000000000000", { token: t.ADM }), await api("GET", "/alunos")];
  const ok = r.every(x => x.j?.error?.code && x.j?.error?.message);
  return { ok, obtido: r.map(x => `${x.s} ${x.code}`).join("; ") };
});

await caso("T40", "RF27 RF28 RNF13 RNF14", "Páginas públicas, PWA e região (inspeção)", "Conferir no código as rotas públicas, o manifesto do aplicativo, o service worker e a região da função na Vercel.", "/privacidade e /sobre fora da área logada; manifesto presente; service worker não guarda /api; região gru1.", async () => {
  const rotas = readFileSync(path.join(raiz, "apps/web/src/app/routes.tsx"), "utf8");
  const sw = readFileSync(path.join(raiz, "apps/web/public/sw.js"), "utf8");
  const manifesto = JSON.parse(readFileSync(path.join(raiz, "apps/web/public/manifest.webmanifest"), "utf8"));
  const vercel = JSON.parse(readFileSync(path.join(raiz, "vercel.json"), "utf8"));
  const a = rotas.includes("/privacidade") && rotas.includes("/sobre");
  const b = !!manifesto.name && /pathname\.startsWith\("\/api\/"\)\) return/.test(sw);
  const c = (vercel.regions ?? []).includes("gru1");
  return { ok: a && b && c, obtido: `rotas públicas ${a ? "presentes" : "ausentes"}; manifesto "${manifesto.name}" e service worker ignorando /api: ${b ? "sim" : "não"}; região ${vercel.regions}` };
});

await caso("T44", "RF04 RF07 RN04", "Registro por funcionário, coordenação e direção", "Administração cria contas de funcionário e de vice-coordenação; o funcionário registra e consulta; coordenação e direção registram e tentam tratar a própria ocorrência.", "Funcionário 201, vê só a dele e não muda status; coordenação não trata a própria quando há vice (403) e o vice trata; direção, única na função, encerra a própria e o histórico marca.", async () => {
  const conta = async (papel) => {
    const email = `${papel.toLowerCase().replace("_", "-")}.${sufixo44}@escola.polar`;
    const criada = await api("POST", "/usuarios", { token: t.ADM, body: { nome: "Conta " + papel, email, papel } });
    const entrada = await entrar(email, criada.j.senhaTemporaria);
    const troca = await api("POST", "/auth/alterar-senha", { token: entrada.token, body: { senhaAtual: criada.j.senhaTemporaria, novaSenha: senhaSeed } });
    return { id: criada.j.data.id, token: troca.token, s: criada.s };
  };
  const funcionario = await conta("FUNCIONARIO");
  const vice = await conta("VICE_COORDENADOR");
  const dele = await nova(funcionario.token);
  const lista = (await api("GET", "/ocorrencias", { token: funcionario.token })).j.data;
  const semPermissao = await status(funcionario.token, dele.j.data.id, "EM_ANALISE");

  const daCoord = (await nova(t.COORD)).j.data;
  const impedida = await status(t.COORD, daCoord.id, "EM_ANALISE");
  const peloVice = await status(vice.token, daCoord.id, "EM_ANALISE");

  const daDirecao = (await nova(t.DIR)).j.data;
  await status(vice.token, daDirecao.id, "EM_ANALISE");
  await status(vice.token, daDirecao.id, "RESOLVIDA");
  const encerrada = await status(t.DIR, daDirecao.id, "ENCERRADA");
  const ultima = (await historico(daDirecao.id)).at(-1).acao;
  // As contas deste caso saem para nao mudar os destinatarios dos casos seguintes.
  for (const c of [funcionario, vice]) await api("PATCH", `/usuarios/${c.id}`, { token: t.ADM, body: { ativo: false } });

  const ok = funcionario.s === 201 && vice.s === 201 && dele.s === 201 && lista.length === 1 && semPermissao.s === 403 &&
    impedida.s === 403 && peloVice.s === 200 && encerrada.s === 200 && ultima.endsWith("(por quem registrou)");
  return { ok, obtido: `funcionário: registro ${dele.s}, vê ${lista.length}, status ${semPermissao.s}; coordenação na própria ${impedida.s}, vice ${peloVice.s}; direção na própria ${encerrada.s}; histórico: ${ultima.endsWith("(por quem registrou)") ? "marcado" : "sem marca"}` };
});

await caso("T45", "RF04", "Papel do aluno na ocorrência", "Professor registra discriminação sem informar o papel, depois como vítima; registra um atraso sem papel; a coordenação consulta o relatório.", "400 sem o papel; 201 com o papel gravado; categoria comum fica como não informado; o relatório traz o papel.", async () => {
  const categoria = "Discriminação (racismo, homofobia etc.)";
  const a = await nova(t.PROF, { categoria });
  const b = await nova(t.PROF, { categoria, papelAluno: "VITIMA" });
  const c = await nova(t.PROF);
  const linhas = (await api("GET", "/relatorios/ocorrencias", { token: t.COORD })).j?.data?.ocorrencias ?? [];
  const noRelatorio = linhas.find((o) => o.id === b.j?.data?.id)?.papelAluno;
  const papelDe = (x) => x.j?.data?.envolvidos?.[0]?.papel;
  const ok = a.s === 400 && b.s === 201 && papelDe(b) === "VITIMA" && c.s === 201 && papelDe(c) === "NAO_INFORMADO" && noRelatorio === "VITIMA";
  return { ok, obtido: `sem o papel ${a.s}; como vítima ${b.s}; atraso ${c.s} (${papelDe(c)}); no relatório: ${noRelatorio ?? "ausente"}` };
});

await caso("T46", "RF04 RF21", "Vários alunos na mesma ocorrência", "Professor registra uma ocorrência com todos os alunos ativos (mais de cinco), primeiro sem o papel de um deles; a coordenação abre os links de ciência e o relatório; o professor retira alunos.", "400 sem o papel de todos; 201 com todos; um link por aluno, que mostra só o próprio; ciência gravada só para ele; relatório com uma linha por aluno e uma ocorrência no total; edição retira alunos e o link deles deixa de valer.", async () => {
  const ativos = (await api("GET", "/alunos", { token: t.PROF })).j.data.filter((a) => a.ativo);
  const papeis = ["AUTOR", "VITIMA", "ENVOLVIDO"];
  const lista = ativos.map((a, i) => ({ alunoId: a.id, papel: papeis[i % 3] }));
  const semUm = lista.map((e, i) => (i === lista.length - 1 ? { alunoId: e.alunoId } : e));
  const antes = (await api("GET", "/relatorios/ocorrencias", { token: t.COORD })).j.data.total;
  const recusada = await nova(t.PROF, { alunoId: undefined, envolvidos: semUm });
  const criada = await nova(t.PROF, { alunoId: undefined, envolvidos: lista });
  const id = criada.j?.data?.id;
  const ciencia = (await api("GET", `/ocorrencias/${id}/ciencia`, { token: t.COORD })).j.data.responsaveis;
  const vista = await api("POST", ciencia[1].caminho);
  const soODele = vista.j.data.aluno === ativos[1].nome && !JSON.stringify(vista.j).includes(`"${ativos[0].nome}"`);
  const cientes = (await api("GET", `/ocorrencias/${id}`, { token: t.COORD })).j.data.envolvidos.filter((e) => e.cienciaEm);
  const relatorio = (await api("GET", "/relatorios/ocorrencias", { token: t.COORD })).j.data;
  const linhas = relatorio.ocorrencias.filter((o) => o.id === id).length;
  const edicao = await api("PATCH", `/ocorrencias/${id}`, { token: t.PROF, body: { envolvidos: lista.slice(0, 2) } });
  const retirado = await api("GET", ciencia[2].caminho);
  const mantido = await api("GET", ciencia[1].caminho);
  const ok = ativos.length > 5 && recusada.s === 400 && criada.s === 201 && criada.j.data.envolvidos.length === ativos.length &&
    new Set(ciencia.map((r) => r.caminho)).size === ativos.length && vista.s === 200 && soODele &&
    cientes.length === 1 && cientes[0].alunoId === ativos[1].id && linhas === ativos.length && relatorio.total === antes + 1 &&
    edicao.s === 200 && edicao.j.data.envolvidos.length === 2 && retirado.s === 404 && mantido.s === 200;
  return { ok, obtido: `${ativos.length} alunos; sem um papel ${recusada.s}; registro ${criada.s}; links ${ciencia.length}; página do responsável ${vista.s}, ${soODele ? "só o próprio aluno" : "mostrou outro aluno"}; cientes ${cientes.length}; linhas no relatório ${linhas}, ocorrências a mais no total ${relatorio.total - antes}; retirada ${edicao.s}; link retirado ${retirado.s}; link mantido ${mantido.s}` };
});

await caso("T48", "RF04 RF21", "Pedido do titular pela página pública", "Sem login, uma pessoa envia um pedido; a direção lista e responde ligando ao aluno.", "201 com número e prazo, sem devolver os dados; o pedido aparece sem autor no sistema; a resposta liga o aluno.", async () => {
  const corpo = { tipo: "ACESSO", solicitante: "Pessoa do Roteiro", vinculo: "responsável", contato: "pessoa@familia.test", alunoInformado: "", detalhes: "Quero ver os registros." };
  const a = await api("POST", "/publico/solicitacoes", { body: corpo });
  const ruim = await api("POST", "/publico/solicitacoes", { body: { ...corpo, contato: "" } });
  const lista = (await api("GET", "/lgpd/solicitacoes", { token: t.DIR })).j.data;
  const dele = lista.find((s) => s.solicitante === corpo.solicitante);
  const aluno2 = (await api("GET", "/alunos", { token: t.ADM })).j.data.find((x) => x.ativo);
  const resposta = await api("PATCH", `/lgpd/solicitacoes/${dele?.id}`, { token: t.DIR, body: { situacao: "ATENDIDA", resposta: "Entregue.", alunoId: aluno2.id } });
  const ok = a.s === 201 && !!a.j.data.protocolo && !JSON.stringify(a.j).includes(corpo.solicitante) && ruim.s === 400 && dele?.criadoPorId === null && resposta.s === 200 && resposta.j.data.alunoId === aluno2.id;
  return { ok, obtido: `envio ${a.s}; sem contato ${ruim.s}; autor no sistema: ${dele?.criadoPorId ?? "nenhum"}; resposta ${resposta.s}` };
});

await caso("T49", "RF08 RF17", "Retificação e resumo para a Conviva", "Com a ocorrência em análise, a coordenação anota uma retificação e copia o resumo; o professor tenta as duas ações.", "201 sem mudar o status; histórico com a retificação; resumo sem o nome do aluno e sem o relato quando não pedido; professor 403.", async () => {
  const o = (await nova(t.PROF)).j.data;
  const cedo = await api("POST", `/ocorrencias/${o.id}/retificacoes`, { token: t.COORD, body: { texto: "Antes de sair de registrada." } });
  await status(t.COORD, o.id, "EM_ANALISE");
  const a = await api("POST", `/ocorrencias/${o.id}/retificacoes`, { token: t.COORD, body: { texto: "Onde se lê sala 3, leia-se sala 4." } });
  const p = await api("POST", `/ocorrencias/${o.id}/retificacoes`, { token: t.PROF, body: { texto: "Tentativa do professor." } });
  const depois = (await api("GET", `/ocorrencias/${o.id}`, { token: t.COORD })).j.data;
  const ultima = (await historico(o.id)).at(-1);
  const resumo = await api("POST", `/ocorrencias/${o.id}/resumo-conviva`, { token: t.COORD, body: {} });
  const negado = await api("POST", `/ocorrencias/${o.id}/resumo-conviva`, { token: t.PROF, body: {} });
  const texto = resumo.j?.data?.texto ?? "";
  const ok = cedo.s === 409 && a.s === 201 && p.s === 403 && depois.status === "EM_ANALISE" && depois.descricao === o.descricao && ultima.acao === "Retificacao do registro" && resumo.s === 200 && !texto.includes(aluno.nome) && !texto.includes(o.descricao) && negado.s === 403;
  return { ok, obtido: `registrada ${cedo.s}; retificação ${a.s}; professor ${p.s}; status ${depois.status}; resumo ${resumo.s} (nome: ${texto.includes(aluno.nome) ? "sim" : "não"}, relato: ${texto.includes(o.descricao) ? "sim" : "não"}); professor no resumo ${negado.s}` };
});

await caso("T47", "RNF09", "Limite compartilhado entre duas instâncias", "Subir uma segunda API no mesmo banco e alternar 21 tentativas de login de um identificador inexistente entre as duas.", "As 20 primeiras recusadas com 401; a 21ª, na outra instância, com 429.", async () => {
  const porta = PORTA + 1;
  const outra = spawn(process.execPath, ["dist/server.js"], { cwd: path.join(raiz, "apps/api"), env: { ...env, PORT: String(porta) }, stdio: "ignore" });
  const enderecos = [base, `http://127.0.0.1:${porta}/api`];
  try {
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(enderecos[1] + "/health")).ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    const r = [];
    for (let i = 0; i < 21; i++) {
      const x = await fetch(enderecos[i % 2] + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: `duas-${sufixo44}@escola.polar`, senha: "senha-errada-123" }) });
      r.push(x.status);
    }
    return { ok: r.slice(0, 20).every((s) => s === 401) && r[20] === 429, obtido: `1ª a 20ª: ${[...new Set(r.slice(0, 20))].join("/")}; 21ª: ${r[20]}` };
  } finally {
    await new Promise((r) => { outra.once("exit", r); outra.kill(); });
  }
});

await caso("T41", "RNF09", "Limite de tentativas por endereço", "Errar 21 vezes o login de um identificador inexistente a partir do mesmo endereço.", "As 20 primeiras recusadas com 401; a 21ª com 429.", async () => {
  const r = [];
  for (let i = 0; i < 21; i++) r.push((await entrar(`ninguem-${sufixo}@escola.polar`, "senha-errada-123")).s);
  return { ok: r.slice(0, 20).every(s => s === 401) && r[20] === 429, obtido: `1ª a 20ª: ${[...new Set(r.slice(0, 20))].join("/")}; 21ª: ${r[20]}` };
});

await caso("T43", "RF17", "Auditoria de leituras, exportações e compartilhamento", "Coordenação abre uma ocorrência, exporta um relatório e copia o link de ciência; a administração consulta a auditoria por ação.", "200 e 204; um registro de cada ação (consulta, exportação e compartilhamento), com a coordenação como autora; filtro e limite respeitados.", async () => {
  const o = await nova(t.PROF);
  const id = o.j.data.id;
  const a = await api("GET", `/ocorrencias/${id}`, { token: t.COORD });
  const b = await api("POST", "/relatorios/exportacoes", { token: t.COORD, body: { formato: "csv" } });
  const c = await api("POST", `/ocorrencias/${id}/ciencia/compartilhamento`, { token: t.COORD, body: { canal: "copiar" } });
  const coord = (await api("GET", "/auth/me", { token: t.COORD })).j.user.id;
  const de = async (acao, extra = "") => (await api("GET", `/auditoria?acao=${acao}&usuarioId=${coord}&limite=1${extra}`, { token: t.ADM })).j;
  const lida = await de("OCORRENCIA_CONSULTADA", `&entidadeId=${id}`);
  const exportada = await de("RELATORIO_EXPORTADO");
  const enviada = await de("CIENCIA_LINK_COMPARTILHADO", `&entidadeId=${id}`);
  const ok = a.s === 200 && b.s === 204 && c.s === 204 && [lida, exportada, enviada].every(x => x.total === 1 && x.data.length === 1);
  return { ok, obtido: `consulta ${a.s}; exportação ${b.s}; compartilhamento ${c.s}; registros: consulta ${lida.total}, exportação ${exportada.total}, compartilhamento ${enviada.total}` };
});

let recebidas = [];
let smtp = null;
if (remoto === null) {
// E-mail real: a API sobe de novo apontando para um servidor SMTP local que só guarda as mensagens.
// O servidor oferece STARTTLS com um certificado gerado agora (openssl), e a API confia nele por
// NODE_EXTRA_CA_CERTS: como na porta 587 de um provedor real, a API exige TLS (requireTLS).
const certTls = path.join(saida, "smtp-teste.crt"), chaveTls = path.join(saida, "smtp-teste.key");
const geracao = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-keyout", chaveTls, "-out", certTls,
  "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1"], { encoding: "utf8" });
if (geracao.status !== 0) throw new Error("openssl falhou ao gerar o certificado do SMTP de teste: " + (geracao.stderr || geracao.error));
const credenciaisTls = { key: readFileSync(chaveTls), cert: readFileSync(certTls) };

function atenderSmtp(canal, comTls) {
  let dados = false, buf = "", msg = { para: [], corpo: "", tls: comTls };
  const ouvir = d => {
    buf += d.toString("utf8");
    let i;
    while ((i = buf.indexOf("\r\n")) >= 0) {
      const linha = buf.slice(0, i); buf = buf.slice(i + 2);
      if (dados) {
        if (linha === ".") { dados = false; recebidas.push(msg); msg = { para: [], corpo: "", tls: comTls }; canal.write("250 ok\r\n"); }
        else msg.corpo += linha + "\n";
        continue;
      }
      const cmd = linha.toUpperCase();
      if (cmd.startsWith("EHLO")) canal.write(comTls ? "250-smtp-teste\r\n250 AUTH PLAIN LOGIN\r\n" : "250-smtp-teste\r\n250-STARTTLS\r\n250 AUTH PLAIN LOGIN\r\n");
      else if (cmd === "STARTTLS" && !comTls) {
        canal.off("data", ouvir);
        canal.write("220 pronto para TLS\r\n", () => atenderSmtp(new tls.TLSSocket(canal, { isServer: true, ...credenciaisTls }), true));
        return;
      }
      else if (cmd.startsWith("AUTH")) canal.write("235 ok\r\n");
      else if (cmd.startsWith("RCPT")) { msg.para.push(linha.slice(8).replace(/[<>]/g, "")); canal.write("250 ok\r\n"); }
      else if (cmd.startsWith("DATA")) { dados = true; canal.write("354 fim com .\r\n"); }
      else if (cmd.startsWith("QUIT")) { canal.write("221 tchau\r\n"); canal.end(); }
      else canal.write("250 ok\r\n");
    }
  };
  canal.on("data", ouvir);
  canal.on("error", () => {});
}
smtp = net.createServer(sock => {
  sock.write("220 smtp-teste\r\n");
  atenderSmtp(sock, false);
});
await new Promise(r => smtp.listen(2526, "127.0.0.1", r));
await descer();
await subir({ SMTP_HOST: "127.0.0.1", SMTP_PORT: "2526", SMTP_USER: "teste", SMTP_PASS: "teste", SMTP_FROM: "polar@escola.polar", NODE_EXTRA_CA_CERTS: certTls });
t.ADM = (await entrar(contas.ADM, senhaSeed)).token;
t.PROF = (await entrar(contas.PROF, senhaSeed)).token;
t.COORD = (await entrar(contas.COORD, senhaSeed)).token;

}
await caso("T42", "RF13 RN14 RN22", "Envio real dos avisos por e-mail", "Com um servidor SMTP de teste, registrar ocorrência para aluno com e-mail do responsável e conferir as mensagens recebidas.", "Avisos à coordenação, à direção e ao responsável marcados como enviados, todos por TLS; o assunto à equipe não leva o nome do aluno; a mensagem ao responsável traz o link de ciência e não traz a descrição nem a categoria; ocorrência de prioridade baixa não avisa o responsável.", async () => {
  const al = await api("POST", "/alunos", { token: t.ADM, body: { nome: "Aluno Aviso Teste", matricula: `MAIL-${sufixo}`, turmaId: aluno.turmaId, responsavelNome: "Mãe Teste", responsavelEmail: "mae.teste@exemplo.com" } });
  const descricao = "Descrição sigilosa que não pode ir ao responsável " + sufixo;
  const o = await nova(t.PROF, { alunoId: al.j.data.id, descricao, prioridade: "MEDIA" });
  await new Promise(r => setTimeout(r, 1500));
  const n = (await api("GET", `/ocorrencias/${o.j.data.id}/notificacoes`, { token: t.COORD })).j.data;
  const resp = recebidas.find(m => m.para.includes("mae.teste@exemplo.com"));
  const texto = m => m.corpo.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const decod = resp ? texto(resp) : "";
  // Assunto: junta as linhas dobradas e abre as palavras codificadas (=?UTF-8?Q|B?...?=).
  const assunto = m => (/^Subject: (.*(?:\r?\n[ \t].*)*)/m.exec(m.corpo)?.[1] ?? "").replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?utf-8\?([qb])\?(.*?)\?=/gi, (_, tipo, dados) => tipo.toLowerCase() === "b" ? Buffer.from(dados, "base64").toString("utf8")
      : Buffer.from(dados.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, (__, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8"));
  const assuntos = recebidas.map(assunto);
  const nomeNoAssunto = assuntos.some(a => a.includes("Aviso Teste"));
  // O link de ciencia e aleatorio e pode conter qualquer letra: tira antes de procurar a categoria.
  const categoriaAoResponsavel = /categoria|Atraso/i.test(decod.replace(/https?:\/\/\S+/g, ""));
  const baixa = await nova(t.PROF, { alunoId: al.j.data.id, prioridade: "BAIXA" });
  await new Promise(r => setTimeout(r, 800));
  const avisosBaixa = (await api("GET", `/ocorrencias/${baixa.j.data.id}/notificacoes`, { token: t.COORD })).j.data;
  const semResponsavel = avisosBaixa.find(x => x.destinatario === "RESPONSAVEL")?.resultado === "NAO_ENVIADO";
  const temLink = /\/ciencia\//.test(decod);
  const vazou = decod.includes(sufixo) && decod.includes("sigilosa");
  const todasComTls = recebidas.length > 0 && recebidas.every(m => m.tls);
  return { ok: o.s === 201 && n.length >= 3 && n.every(x => x.resultado === "ENVIADO") && !!resp && temLink && !vazou && todasComTls && assuntos.every(Boolean) && !nomeNoAssunto && !categoriaAoResponsavel && semResponsavel, obtido: `registro ${o.s}; ${recebidas.length} mensagens recebidas pelo SMTP de teste, ${todasComTls ? "todas por TLS (STARTTLS)" : "nem todas por TLS"}; avisos: ${n.map(x => `${x.destinatario} ${x.resultado}`).join(", ")}; link de ciência na mensagem ao responsável: ${temLink ? "sim" : "não"}; descrição na mensagem: ${vazou ? "sim" : "não"}; nome no assunto: ${nomeNoAssunto ? "sim" : "não"}; categoria ao responsável: ${categoriaAoResponsavel ? "sim" : "não"}; prioridade baixa avisa o responsável: ${semResponsavel ? "não" : "sim"}` };
});
smtp?.close();

await descer();
casos.sort((a, b) => a.id.localeCompare(b.id));
const meta = { executadoEm: new Date().toISOString(), commit: execSync("git rev-parse --short HEAD", { cwd: raiz }).toString().trim(), node: process.version, banco: remoto !== null ? remoto : pgUrl ? "PostgreSQL 15" : "JSON" };
writeFileSync(path.join(saida, remoto !== null ? "e2e-resultados-publicado.json" : pgUrl ? "e2e-resultados-postgres.json" : "e2e-resultados.json"), JSON.stringify({ meta, casos }, null, 2));
for (const c of casos) console.log(c.id, c.situacao, "|", c.obtido);
rmSync(banco, { force: true });
const executados = casos.filter((c) => c.situacao !== "Não executado");
const aprovados = executados.filter((c) => c.situacao === "Aprovado").length;
const fora = casos.length - executados.length;
console.log(`${aprovados}/${executados.length} aprovados${fora ? ` (${fora} não executados no ambiente publicado)` : ""}`);
if (aprovados !== executados.length) process.exitCode = 1;
