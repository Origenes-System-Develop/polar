# Segurança e LGPD no POLAR

## 1. Medidas de segurança implementadas

| Medida | Implementação | Referência OWASP |
| --- | --- | --- |
| Senhas nunca em texto puro | bcrypt (custo 10) em `auth.service.ts`; nenhuma resposta expõe `senha_hash` | A02 Cryptographic Failures |
| Sessão revogável | JWT assinado (`JWT_SECRET` ≥ 32 chars, obrigatório — a API não sobe sem ele), com expiração configurável e issuer fixo, em cookie `HttpOnly`, `Secure` (em produção) e `SameSite=Strict`. A cada requisição a API confere no banco se a conta está ativa, o papel atual e a versão do token; sair, desativar, trocar ou redefinir a senha e mudar o papel encerram as sessões abertas | A07 Identification & Auth Failures |
| CSRF | `SameSite=Strict` e recusa (403) de escrita cujo cabeçalho `Origin` não seja o da própria aplicação nem conste em `CORS_ORIGIN` | A01 |
| Autorização no servidor | Middleware `authorize(permissao)` por rota + regras de negócio no service (a UI apenas oculta) | A01 Broken Access Control |
| Bloqueio de força bruta | 5 tentativas inválidas → bloqueio de 15 min (423); limite de tentativas no login (429) por IP + e-mail e, mais alto, por IP, com o IP real do cliente atrás do proxy da Vercel (contadores no banco, valem para todas as instâncias; a chave é um resumo SHA-256, sem guardar IP nem e-mail); mensagem genérica que não revela se o e-mail existe | A07 |
| Validação de entrada | Zod em todos os endpoints; descrição ≥ 10 chars; caracteres de controle rejeitados; HTML removido (texto puro) | A03 Injection |
| SQL parametrizado | 100% das queries via placeholders `$1..$n` do pg — zero concatenação de SQL | A03 Injection |
| Cabeçalhos de proteção | `helmet` (CSP, X-Content-Type-Options, frame-ancestors etc.) | A05 Security Misconfiguration |
| CORS restrito | Lista de origens explícita via `CORS_ORIGIN` | A05 |
| Política de senha | 8–72 caracteres, sem espaços nas bordas, sem caracteres de controle; troca obrigatória no primeiro login de conta criada por ADM: até a troca (tela Meu perfil), a API responde 403 `TROCA_SENHA_OBRIGATORIA` em tudo, exceto `/auth/me`, `/auth/alterar-senha` e `/auth/sair` | A07 |
| Segredos fora do código | Tudo por variável de ambiente; `.env` no `.gitignore`; senha bootstrap fraca derruba o boot em produção | A05 |
| Logs do servidor | Erros e falhas de e-mail são registrados sem e-mails e sem o `detail` do pg (`shared/utils/logs.ts`); o bootstrap não imprime o e-mail do admin | A09 Logging Failures |
| Minimização nas saídas | Relatório e exportações sem texto livre por padrão; exportação completa restrita à direção e ao ADM, com confirmação e registro; aviso quando o texto livre parece ter dado pessoal ou de saúde | A01 |
| Trilha de auditoria | `audit_logs` para acesso (entrada, falha, saída), criação e edição de entidades, transições de status, leitura de ocorrência e ficha de aluno (uma por pessoa e hora), relatórios consultados e exportados, envio do link de ciência e moderação confirmada; tela com filtros para o ADM; toda linha tem autor ou diz quem agiu | A09 Logging Failures |
| Histórico e auditoria só com inclusões | Não há rota de edição (tentativa → 405) e gatilhos do banco recusam `UPDATE`, `DELETE` e `TRUNCATE` em `ocorrencia_historico` e `audit_logs`. As exceções (anonimização da LGPD e reset de base de teste) são pedidas dentro de uma transação. Quem administra o banco pode desligar o gatilho | A08 Integrity Failures |
| Payload limitado | `express.json({ limit: "1mb" })` | — |

### Pendências conhecidas (transparência)

- Sem refresh token / expiração por inatividade (sessão expira pelo tempo do JWT).
- Sair encerra todas as sessões da conta, e não só a do navegador usado.
- Recuperação de senha por e-mail só existe com SMTP e `APP_URL` configurados; sem eles, a direção ou a administração redefine. O tempo de resposta tem um piso de 2 s, mas um servidor de e-mail lento ainda pode distinguir conta existente.
- Recomendado: usuário PostgreSQL da aplicação com privilégios mínimos (sem DDL) — tarefa aberta para o setor de Banco de Dados.

## 2. LGPD (Lei 13.709/2018)

O POLAR trata dados pessoais de **menores de idade** (nome, matrícula, turma, relatos disciplinares). Posição do projeto:

### Base legal

Art. 7º, e art. 14 (dados de crianças e adolescentes tratados no seu melhor interesse): o tratamento se dá **para a execução de políticas públicas de educação** pela própria instituição de ensino, no exercício de suas atribuições legais (acompanhamento pedagógico e disciplinar previsto no regimento escolar). Não há uso comercial, compartilhamento com terceiros nem decisão automatizada.

### Princípios aplicados no design

| Princípio (art. 6º) | Como o POLAR atende |
| --- | --- |
| **Minimização** | Só os dados necessários: nome, matrícula, turma e contato do responsável. **Não** coleta CPF, RG, endereço, foto, biometria ou dado sensível (art. 5º, II) |
| **Necessidade e finalidade** | Dado usado exclusivamente para o acompanhamento institucional de ocorrências |
| **Livre acesso / transparência** | A escola (controladora) pode extrair o histórico completo de um aluno para atender solicitação do responsável |
| **Segurança** | Seção 1 acima; acesso segregado por papel; professor só vê o que registrou |
| **Prevenção** | Inativação lógica preserva contexto sem exposição; contas desligadas são inativadas |
| **Responsabilização** | `audit_logs` registra quem acessou/alterou o quê e quando |

### Papéis LGPD

- **Controladora**: a instituição de ensino (define finalidade e meios).
- **Operadores**: usuários do sistema (professores, coordenação, direção) no exercício da função.
- O sistema é ferramenta interna da escola; não há transferência internacional nem compartilhamento externo de dados.

### Direitos do titular e incidentes

Direção e ADM registram os pedidos (art. 18), com prazo de 15 dias, e exportam os dados de um aluno. Incidentes são registrados com os itens do art. 48 e o ADM pode encerrar todas as sessões. Ver [inventário de dados](lgpd/inventario-de-dados.md) e [plano de incidentes](lgpd/plano-de-incidentes.md).

### Retenção

A auditoria tem prazo próprio, definido em Configurações (sem número padrão: depende da escola ou da Secretaria). Uma tarefa mensal do banco apaga o que passou do prazo e registra quantas linhas saíram.

Recomendação ao cliente: manter registros pelo período de vida escolar do aluno + prazo do regimento interno, e anonimizar após esse prazo. A anonimização (ADM, aluno desativado) apaga, numa transação só, nome, matrícula e dados do responsável, o texto das ocorrências, as observações do histórico e as justificativas de falta; troca por `[aluno anonimizado]` as menções ao nome e à matrícula em outras ocorrências e na auditoria; e registra quantas linhas mudaram. A busca de menções é textual: não encontra apelido nem abreviação, e não percorre observações do histórico de outras ocorrências. Os avisos por e-mail guardam só o papel do destinatário.

### O que o sistema deliberadamente NÃO faz (redução de risco)

- Não expõe dados a alunos nem responsáveis (não são usuários).
- A única saída de dados é o e-mail de encaminhamento de ocorrência (SMTP configurado pela escola, desligado sem `SMTP_HOST`). Vai para coordenação, direção e o e-mail do responsável cadastrado no aluno. O e-mail ao responsável traz nome do aluno e data, nunca a descrição, e só mostra a categoria se a escola ligar a opção; sai a partir da prioridade configurada (padrão: média). A equipe recebe nome, categoria, prioridade e o link, sem o nome no assunto. Com vários alunos, cada responsável recebe um e-mail e um link só sobre o próprio aluno. O link de ciência vence em 30 dias e pode ser trocado. Não há SMS, push nem outras APIs de terceiros.
- Não usa IA sobre dados de alunos.
- Não publica ranking ou comparação entre alunos.
