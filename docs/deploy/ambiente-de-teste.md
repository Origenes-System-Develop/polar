# Ambiente de teste publicado

Para repetir o roteiro ponta a ponta fora da máquina e conferir o que só aparece publicado (várias instâncias da API, o aplicativo instalado, o cookie com HTTPS). Custo zero: o plano gratuito do Supabase permite dois projetos ativos.

**Nunca rode o roteiro contra a produção.** Ele cria contas, alunos e ocorrências e bloqueia contas de propósito; o script recusa o endereço de produção.

## 1. Banco

1. Crie um segundo projeto no Supabase (nome `polar-teste`, região São Paulo), como em [supabase.md](supabase.md).
2. Rode o `database/schema.sql` no SQL Editor.

## 2. Publicação

1. Na Vercel, crie um projeto a partir deste repositório com o ramo de produção `develop`.
2. Variáveis: `DATABASE_PROVIDER=postgres`, `DATABASE_URL` (pooler do projeto de teste), `DATABASE_SSL=true`, `NODE_ENV=production`, um `JWT_SECRET` próprio, `CORS_ORIGIN` e `APP_URL` com o endereço de teste. Deixe o SMTP vazio.
3. Anote o endereço publicado.

## 3. Rodar o roteiro

O banco precisa estar recém-semeado a cada execução. Na raiz do repositório, no PowerShell:

```powershell
$env:DATABASE_PROVIDER = "postgres"
$env:DATABASE_URL = Read-Host "DATABASE_URL do projeto de TESTE"
$env:DATABASE_SSL = "true"
$env:SEED_SENHA_PADRAO = Read-Host "Senha para as contas de teste"
pnpm seed
$env:E2E_SENHA = $env:SEED_SENHA_PADRAO
node scripts/e2e.mjs (Get-Location).Path --url https://seu-ambiente-de-teste.vercel.app
```

Para repetir, apague os dados do banco de teste (comando em [supabase.md](supabase.md), passo 5) e semeie de novo.

Ficam de fora dois casos que exigem controlar o servidor: T10 (reiniciar a API) e T42 (servidor de e-mail local). O resultado sai em `e2e-saida/e2e-resultados-publicado.json`.

Limite conhecido: o limite de tentativas de login por endereço (200 a cada 15 minutos) vale no ambiente publicado; espere esse intervalo entre execuções seguidas.
