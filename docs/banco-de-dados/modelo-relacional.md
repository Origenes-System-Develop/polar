# Modelo Relacional do POLAR (PostgreSQL 15)

Fonte da verdade: [database/schema.sql](../../database/schema.sql). Encoding UTF-8 (padrão do PostgreSQL), porque acentuação PT-BR é requisito de negócio.

## DER

```mermaid
erDiagram
    users ||--o{ ocorrencias : "registra (criado_por_id)"
    users ||--o{ ocorrencia_historico : "executa (usuario_id)"
    users ||--o{ audit_logs : "gera"
    turmas ||--o{ alunos : "agrupa"
    alunos ||--o{ ocorrencia_alunos : "participa"
    ocorrencias ||--|{ ocorrencia_alunos : "envolve"
    alunos |o--o{ solicitacoes_titular : "pedido sobre"
    ocorrencias ||--o{ ocorrencia_historico : "gera (append-only)"
    ocorrencias ||--o{ notificacoes_ocorrencia : "encaminha"
    categorias_ocorrencia |o--o{ ocorrencias : "classifica (categoria_id)"

    users {
        char36 id PK
        varchar nome
        varchar email UK
        enum papel "PROFESSOR|FUNCIONARIO|COORDENADOR|VICE_COORDENADOR|DIRETOR|VICE_DIRETOR|ADM"
        varchar senha_hash "bcrypt"
        tinyint ativo
        tinyint precisa_trocar_senha
        int tentativas_login_invalidas
        datetime bloqueado_ate
        datetime ultimo_login_em
        int versao_token "revoga sessoes"
    }
    turmas {
        char36 id PK
        varchar nome UK
        int ano_letivo
        varchar turno
        enum tipo_ensino "REGULAR|TECNICO"
        tinyint ativa
    }
    alunos {
        char36 id PK
        varchar nome
        varchar matricula UK
        char36 turma_id FK
        varchar responsavel_nome
        varchar responsavel_contato
        datetime consentimento_em "so quando a escola exige"
        char36 consentimento_por_id
        text consentimento_termo
        tinyint ativo
    }
    ocorrencias {
        char36 id PK
        char36 aluno_id FK
        varchar categoria
        varchar categoria_id FK
        enum prioridade "BAIXA|MEDIA|ALTA|URGENTE"
        text descricao
        enum status "REGISTRADA|EM_ANALISE|RESOLVIDA|ENCERRADA"
        char36 criado_por_id FK
    }
    ocorrencia_alunos {
        char36 ocorrencia_id PK
        char36 aluno_id PK
        enum papel "NAO_INFORMADO|AUTOR|VITIMA|ENVOLVIDO"
        int ordem
        datetime ciencia_em
    }
    ocorrencia_historico {
        char36 id PK
        char36 ocorrencia_id FK
        enum status
        varchar acao
        text observacao "encaminhamento opcional"
        char36 usuario_id FK
        datetime criado_em
    }
    notificacoes_ocorrencia {
        char36 id PK
        char36 ocorrencia_id FK
        varchar destinatario "PAET|COORDENACAO|DIRECAO"
        varchar resultado "ENVIADO"
        datetime criado_em
    }
    solicitacoes_titular {
        char36 id PK
        varchar tipo
        char36 aluno_id FK "opcional"
        varchar solicitante
        varchar contato "pedido pela pagina publica"
        varchar aluno_informado
        varchar detalhes
        date recebida_em
        date prazo_em
        char36 criado_por_id "nulo quando veio da pagina publica"
    }
    audit_logs {
        char36 id PK
        char36 usuario_id FK
        varchar acao
        varchar entidade
        char36 entidade_id
        json metadata
    }
```

(`categorias_ocorrencia` — id, nome único, ativa, ordem — é a lista que o formulário mostra e a API aceita (`GET /api/categorias`). A ocorrência guarda o nome como texto, o que preserva o valor histórico se a categoria for renomeada, e `categoria_id`, preenchida por gatilho; registro antigo com texto fora da lista fica sem a chave.)

## Dicionário de dados (resumo por tabela)

| Tabela | Papel no domínio | Chaves e restrições |
| --- | --- | --- |
| `users` | Contas que autenticam | PK `id`; UNIQUE `email`; `papel` do tipo `papel_usuario`; senha só em hash |
| `turmas` | Agrupamento institucional | PK `id`; UNIQUE `nome`; `tipo_ensino` é `REGULAR` ou `TECNICO`; inativação lógica (`ativa`) |
| `alunos` | Entidade de dados (não autentica) | PK `id`; UNIQUE `matricula`; FK `turma_id`; inativação lógica |
| `categorias_ocorrencia` | Tipos oficiais de ocorrência | PK `id`; UNIQUE `nome`; desativa sem excluir |
| `ocorrencias` | Núcleo do domínio | FKs `aluno_id`, `criado_por_id`; ENUMs de status/prioridade; sem DELETE |
| `ocorrencia_alunos` | Alunos de cada ocorrência, sem limite, com o papel no fato e a ciência do responsável | PK `(ocorrencia_id, aluno_id)`; `ocorrencias.aluno_id` guarda o primeiro da lista |
| `ocorrencia_historico` | Trilha imutável | FKs; **append-only: só INSERT em todas as camadas**, com gatilho no banco |
| `notificacoes_ocorrencia` | Encaminhamentos automáticos | FK da ocorrência; destinatário validado e resultado do envio registrado |
| `alunos_turmas_historico` | Turmas do aluno por ano | FK do aluno |
| `configuracoes` | Ajustes da escola (nome, privacidade, aviso, consentimento, prazos) | Uma linha por chave |
| `recuperacao_senha` | Link de senha nova | Guarda só o resumo do token, com validade |
| `solicitacoes_titular` | Pedidos de titulares (LGPD, art. 18) | FK opcional do aluno; prazo gravado |
| `incidentes` | Registro de incidentes (art. 48) | - |
| `audit_logs` | Auditoria de ações sensíveis | `metadata` JSONB; índice por entidade; só inclusões (gatilho) |
| `tentativas_login` | Limite de tentativas de login | PK `chave` (resumo SHA-256); janela em `expira_em` |

## Índices

- `ocorrencias`: `status`, `aluno_id`, `criado_por_id`, `criado_em` — cobrem a lista filtrada, o histórico por aluno (reincidência), a visão "minhas ocorrências" do professor e a ordenação temporal.
- `ocorrencia_historico`: `ocorrencia_id` — timeline do detalhe.
- `audit_logs`: `(entidade, entidade_id)` e `criado_em`.
- Funcionais sobre `LOWER()` em `users(email)`, `alunos(matricula)` e `turmas(nome)`: no PostgreSQL a comparação é sensível a caixa, então as buscas usam `LOWER()` e sem estes índices virariam seq scan.

## Regras de integridade que o banco garante

1. FKs impedem aluno inexistente em uma ocorrência, ocorrência sem aluno, aluno sem turma, histórico sem ocorrência.
2. Os tipos `status_ocorrencia`, `papel_usuario`, `prioridade_ocorrencia` e `tipo_ensino` impedem valores fora do domínio (defesa em profundidade — o backend valida antes).
3. UNIQUEs impedem e-mail, matrícula e nome de turma duplicados.
4. Datas em `TIMESTAMPTZ(3)` UTC geradas pelo backend — o banco nunca inventa data de negócio.
