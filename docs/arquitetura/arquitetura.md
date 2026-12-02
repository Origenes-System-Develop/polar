# Arquitetura do POLAR

Versão 3.4.

## Visão em três camadas

```mermaid
flowchart LR
    subgraph Apresentacao
        WEB["apps/web<br/>React 18 + Vite + TypeScript"]
    end
    subgraph Aplicacao
        API["apps/api<br/>Node.js + Express 5 + TypeScript"]
        AUTH["Sessão em cookie + bcrypt"]
        RBAC["Permissões por perfil"]
        VAL["Validação: Zod"]
    end
    subgraph Persistencia
        PG[("PostgreSQL<br/>Supabase")]
    end
    WEB -- "HTTP/JSON (REST) em /api" --> API
    API --- AUTH
    API --- RBAC
    API --- VAL
    API -- "pg (pool + transações)" --> PG
```

O PostgreSQL publicado está na versão 17.6; o CI testa com a versão 15. Em desenvolvimento, o padrão é um banco em arquivo JSON, recusado em produção.

## Implantação

| Ambiente | Interface | API | Banco |
| --- | --- | --- | --- |
| Publicado (Vercel) | Arquivos estáticos de `apps/web/dist` servidos pela CDN | Função sob `/api` (`api/index.ts`), região `gru1` | Supabase, região de São Paulo |
| Docker (alternativa) | Servida pela própria API, na mesma origem | Processo `apps/api/dist/server.js` | PostgreSQL informado em `DATABASE_URL` |
| Desenvolvimento | Vite em `:5173`, que encaminha `/api` | `:3000` | Arquivo JSON ou PostgreSQL |

A Vercel chama uma vez por mês a rota `/api/tarefas/prazo-de-guarda`, protegida por `CRON_SECRET`. Detalhes em [deploy na Vercel](../deploy/vercel.md) e [banco no Supabase](../deploy/supabase.md).

## Estrutura do monorepo (pnpm workspaces)

```text
api/                         # Entrada serverless da Vercel
apps/
  api/                       # Backend
    src/modules/<dominio>/   # rotas, controller, service e schemas Zod por módulo
    src/shared/
      database/repositories/ # INTERFACES + implementação em arquivo JSON (dev)
      database/postgres/     # implementação PostgreSQL (oficial)
      permissions/           # mapa central de permissões
      middlewares/           # sessão, origem e limites de requisições
      errors/                # erros tipados e contrato único de erro
    tests/                   # unidade e integração (Vitest, API HTTP real)
  web/                       # Frontend
    src/features/<tela>/     # páginas por funcionalidade
    src/components/          # componentes reutilizados
    src/services/            # cliente HTTP tipado
database/                    # schema.sql (PostgreSQL), contas.ts, seed.ts
docs/                        # esta documentação
scripts/                     # ponta a ponta, acessibilidade, contraste e manutenção de contas
```

Módulos da API: `auth`, `users`, `turmas`, `alunos`, `categorias`, `ocorrencias`, `ciencia`, `dashboard`, `relatorios`, `auditoria`, `escola`, `lgpd`, `publico` e `tarefas`.

## Padrões aplicados

| Padrão | Onde | Por quê |
| --- | --- | --- |
| **MVC por módulo** | `routes → controller → service` | Separa transporte, orquestração e regra de negócio |
| **Repository** | `shared/database/repositories/*` definem as interfaces; JSON e PostgreSQL as implementam | Trocar a persistência sem mudar a regra de negócio |
| **Injeção de dependência** | `shared/services.ts` monta o contêiner | Testes trocam o banco e o envio de e-mail |
| **Máquina de estados** | `ocorrencias.service.ts` | O fluxo institucional não pode ser pulado |
| **Somente inclusão** | `ocorrencia_historico` e `audit_logs` | A API não edita; gatilhos no banco recusam alterar ou apagar |
| **Transações** | repositórios PostgreSQL | Mudanças relacionadas são gravadas juntas |

Os gatilhos têm exceções controladas para anonimização, limpeza da auditoria pelo prazo de guarda e reinício de contas. Quem administra o banco consegue desligá-los: a proteção é contra alteração pela aplicação ou por engano.

## Segurança

- **Sessão:** token assinado em cookie `HttpOnly` e `SameSite=Strict`, restrito a `/api`, com validade de 8 horas. A conta é conferida no banco a cada requisição, por isso desativação, troca de senha ou de perfil encerram as sessões.
- **Requisições de escrita:** recusadas quando vêm de outra origem; CORS restrito e cabeçalhos com Helmet.
- **Senhas:** resumo com bcrypt; 5 erros bloqueiam a conta por 15 minutos; limite de tentativas contado no banco, comum a todas as instâncias.
- **Permissões:** conferidas no servidor (`shared/permissions/permissions.ts`); professor e funcionário só veem o que registraram.

Mais em [segurança e LGPD](../seguranca-e-lgpd.md).

## Decisões registradas (ADRs)

- [Migração da lógica principal para Node.js + TypeScript](decisao-migracao-node-typescript.md)
- [PostgreSQL no Supabase e deploy na Vercel](decisao-postgres.md)

## Fluxo de uma requisição

```mermaid
sequenceDiagram
    participant P as Professor (navegador)
    participant A as API Express
    participant S as OcorrenciasService
    participant R as Repositórios
    participant DB as PostgreSQL

    P->>A: POST /api/ocorrencias (cookie de sessão)
    A->>A: confere origem, sessão e permissão
    A->>S: create (dados validados com Zod, autor da sessão)
    S->>S: categoria, alunos, papéis e duplicata em 5 min
    S->>R: grava ocorrência, alunos e histórico
    R->>DB: transação
    S->>S: avisos por e-mail, quando configurados
    S->>R: registra na auditoria
    A-->>P: 201 { data }
```

Uma falha no envio de e-mail não desfaz o registro; o resultado do envio fica anotado.
