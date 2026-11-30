// Auditoria automatica de acessibilidade (axe-core, WCAG 2.2 A e AA) nas telas do sistema.
// Termina com codigo 1 se houver qualquer violacao.
//
// Uso (na raiz, depois de `pnpm build`):
//   node scripts/acessibilidade.mjs <pasta com node_modules de playwright-core e axe-core>
// A pasta fica fora do repositorio, para o projeto nao ganhar dependencia:
//   npm init -y && npm install playwright-core@1.65.1 axe-core@4.10.2
// Usa o Google Chrome instalado na maquina (nao baixa navegador).
//
// Sobe a API compilada com banco em arquivo e os dados do seed, e a interface compilada pelo
// `vite preview`, que repassa /api como em producao. O auditor so acha parte dos problemas: o
// roteiro manual esta em docs/testes/roteiro-acessibilidade.md.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ferramentas = path.resolve(process.argv[2] ?? process.env.FERRAMENTAS ?? ".");
const exigir = createRequire(path.join(ferramentas, "package.json"));
const { chromium } = exigir("playwright-core");
const axe = readFileSync(exigir.resolve("axe-core/axe.min.js"), "utf8");

const PORTA_API = 3557;
const PORTA_WEB = 4557;
const WEB = `http://localhost:${PORTA_WEB}`;
const API = `http://127.0.0.1:${PORTA_API}/api`;
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
// [tema, largura, altura]: janela baixa, computador, celular e tema escuro.
const JANELAS = [
  ["light", 1366, 768],
  ["light", 1280, 720],
  ["light", 390, 844],
  ["dark", 1366, 768]
];

const saida = path.join(raiz, "a11y-saida");
mkdirSync(saida, { recursive: true });
const banco = path.join(saida, "a11y-db.json");
rmSync(banco, { force: true });
const senha = "Seed-" + randomBytes(9).toString("hex");
const env = {
  ...process.env,
  NODE_ENV: "development",
  PORT: String(PORTA_API),
  DATABASE_PROVIDER: "json",
  DATABASE_JSON_PATH: banco,
  SEED_SENHA_PADRAO: senha,
  JWT_SECRET: randomBytes(32).toString("hex"),
  SMTP_HOST: "",
  BOOTSTRAP_ADMIN_PASSWORD: "",
  CORS_ORIGIN: WEB,
  APP_URL: WEB,
  API_PROXY: `http://127.0.0.1:${PORTA_API}`
};

const seed = spawnSync("pnpm --dir apps/api exec tsx ../../database/seed.ts", { cwd: raiz, env, shell: true, encoding: "utf8" });
if (seed.status !== 0) throw new Error("seed falhou: " + seed.stderr);

const vite = createRequire(path.join(raiz, "apps/web/package.json")).resolve("vite/package.json");
const processos = [
  spawn(process.execPath, ["dist/server.js"], { cwd: path.join(raiz, "apps/api"), env, stdio: "ignore" }),
  spawn(process.execPath, [path.join(path.dirname(vite), "bin/vite.js"), "preview", "--port", String(PORTA_WEB), "--strictPort"], {
    cwd: path.join(raiz, "apps/web"),
    env,
    stdio: "ignore"
  })
];

async function esperar(url) {
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((pronto) => setTimeout(pronto, 200));
  }
  throw new Error("Nao subiu: " + url);
}

const contas = {
  professor: "professor@escola.polar",
  coordenacao: "coordenacao@escola.polar",
  direcao: "direcao@escola.polar",
  adm: "adm@escola.polar"
};

// Dados que as telas precisam mostrar: uma ocorrencia nova (link de ciencia dentro do prazo), um
// pedido sobre dados e um incidente.
async function preparar() {
  const sessao = {};
  for (const [papel, email] of Object.entries(contas)) {
    const r = await fetch(API + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, senha }) });
    sessao[papel] = r.headers.getSetCookie()[0].split(";")[0];
  }
  const pedir = async (papel, metodo, rota, corpo) => {
    const r = await fetch(API + rota, {
      method: metodo,
      headers: { Cookie: sessao[papel], ...(corpo && { "Content-Type": "application/json" }) },
      body: corpo && JSON.stringify(corpo)
    });
    if (!r.ok) throw new Error(`${metodo} ${rota}: ${r.status}`);
    return (await r.json()).data;
  };
  const ocorrencias = await pedir("coordenacao", "GET", "/ocorrencias");
  const alunoId = ocorrencias[0].alunoId;
  const nova = await pedir("professor", "POST", "/ocorrencias", {
    alunoId,
    categoria: "Atraso",
    prioridade: "MEDIA",
    bimestre: 4,
    descricao: "Registro criado pela auditoria de acessibilidade."
  });
  // Dia em Brasilia, como a API confere: em UTC, a noite o dia ja virou e o pedido era recusado.
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  await pedir("direcao", "POST", "/lgpd/solicitacoes", { tipo: "ACESSO", alunoId, solicitante: "Pessoa de teste", recebidaEm: hoje });
  await pedir("direcao", "POST", "/lgpd/incidentes", { conhecidoEm: hoje, naturezaDados: "Dados de teste", titulares: "Ninguem" });
  const ativos = (await pedir("professor", "GET", "/alunos")).filter((a) => a.ativo);
  const varios = await pedir("professor", "POST", "/ocorrencias", {
    envolvidos: ativos.slice(0, 6).map((a, i) => ({ alunoId: a.id, papel: ["AUTOR", "VITIMA", "ENVOLVIDO"][i % 3] })),
    categoria: "Atraso",
    prioridade: "MEDIA",
    bimestre: 4,
    descricao: "Registro com varios alunos criado pela auditoria de acessibilidade."
  });
  const ciencia = await pedir("coordenacao", "GET", `/ocorrencias/${nova.id}/ciencia`);
  return { alunoId, varios: varios.id, nova: nova.id, resolvida: ocorrencias.find((o) => o.status === "RESOLVIDA").id, ciencia: ciencia.caminho };
}

const resultados = [];

async function auditar(pagina, tela, rota, acao) {
  if (rota) await pagina.goto(WEB + rota);
  await pagina.waitForLoadState("networkidle");
  if (acao) await acao(pagina);
  await pagina.waitForTimeout(700);
  // Tela redirecionada (sem permissao, nao encontrada) passaria sem ter sido auditada.
  const aberta = new URL(pagina.url()).pathname;
  if (rota && aberta !== rota.split("#")[0]) throw new Error(`${tela}: esperava ${rota} e abriu ${aberta}`);
  await pagina.evaluate(axe);
  const r = await pagina.evaluate((tags) => window.axe.run(document, { runOnly: { type: "tag", values: tags }, resultTypes: ["violations"] }), TAGS);
  const violacoes = r.violations.map((v) => ({
    regra: v.id,
    impacto: v.impact,
    ajuda: v.help,
    elementos: v.nodes.map((n) => n.target.join(" ")).slice(0, 5)
  }));
  resultados.push({ tela, violacoes });
  console.log(`${tela}: ${violacoes.length ? violacoes.map((v) => `${v.regra} (${v.elementos.join("; ")})`).join(" | ") : "sem violacao"}`);
}

let navegador;
try {
  await esperar(API + "/health");
  await esperar(WEB);
  const dados = await preparar();
  navegador = await chromium.launch({ channel: "chrome" });

  for (const [tema, largura, altura] of JANELAS) {
    const janela = ` [${tema === "dark" ? "escuro " : ""}${largura}x${altura}]`;
    const abrir = async (papel) => {
      const contexto = await navegador.newContext({ viewport: { width: largura, height: altura }, locale: "pt-BR", colorScheme: tema, reducedMotion: "reduce" });
      const pagina = await contexto.newPage();
      if (papel) {
        await pagina.goto(WEB + "/login");
        await pagina.getByLabel(/E-mail/).fill(contas[papel]);
        await pagina.locator("input[type=password]").fill(senha);
        await pagina.locator("button[type=submit]").click();
        await pagina.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15000 });
      }
      return { contexto, pagina };
    };
    const percorrer = async (papel, telas) => {
      const { contexto, pagina } = await abrir(papel);
      for (const [tela, rota, acao] of telas) await auditar(pagina, tela + janela, rota, acao);
      await contexto.close();
    };

    await percorrer(null, [
      ["Login", "/login"],
      ["Esqueci minha senha", "/esqueci-senha"],
      ["Nova senha", "/redefinir-senha#token-de-teste-da-auditoria"],
      ["Privacidade", "/privacidade"],
      ["Acessibilidade", "/acessibilidade"],
      ["Sobre", "/sobre"],
      ["Ciencia do responsavel", dados.ciencia]
    ]);
    await percorrer("professor", [
      ["Inicio do professor", "/"],
      ["Registrar ocorrencia", "/ocorrencias/nova"],
      [
        "Registrar com varios alunos",
        "/ocorrencias/nova",
        async (p) => {
          await p.getByRole("option").first().click();
          await p.getByRole("button", { name: "Adicionar outro aluno" }).click();
          await p.getByRole("option").first().click();
          await p.getByRole("button", { name: "Registrar", exact: true }).click();
        }
      ],
      ["Meu perfil", "/perfil"]
    ]);
    await percorrer("coordenacao", [
      ["Pendencias", "/pendencias"],
      ["Lista de ocorrencias", "/ocorrencias"],
      ["Detalhe da ocorrencia", `/ocorrencias/${dados.nova}`],
      [
        "Detalhe com varios alunos",
        `/ocorrencias/${dados.varios}`,
        (p) => p.locator("summary").first().click()
      ],
      ["Historico do aluno", `/alunos/${dados.alunoId}`],
      ["Relatorios", "/relatorios"]
    ]);
    await percorrer("direcao", [
      ["Detalhe resolvida", `/ocorrencias/${dados.resolvida}`],
      ["Pedidos sobre dados", "/solicitacoes"],
      ["Responder pedido (janela)", "/solicitacoes", (p) => p.getByRole("button", { name: "Responder" }).first().click()],
      ["Incidentes", "/incidentes"]
    ]);
    await percorrer("adm", [
      ["Usuarios", "/usuarios"],
      ["Alunos", "/alunos"],
      ["Turmas", "/turmas"],
      ["Configuracoes", "/configuracoes"],
      ["Auditoria", "/auditoria"],
      ["Virada do ano (janela)", "/turmas", (p) => p.getByRole("button", { name: /Virar ano letivo/ }).first().click()]
    ]);
  }
} finally {
  await navegador?.close();
  for (const processo of processos) processo.kill();
  rmSync(banco, { force: true });
}

writeFileSync(path.join(saida, "acessibilidade.json"), JSON.stringify({ executadoEm: new Date().toISOString(), resultados }, null, 2));
const comViolacao = resultados.filter((r) => r.violacoes.length).length;
console.log(`\n${resultados.length - comViolacao}/${resultados.length} verificacoes sem violacao`);
if (comViolacao) process.exitCode = 1;
