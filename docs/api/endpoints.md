# Endpoints Da API

Todas as rotas vivem sob o prefixo **`/api`** e são em português (decisão registrada do projeto; os aliases legados em inglês foram removidos na v3). Erros seguem o contrato único `{ "error": { "code", "message" } }`.

O prefixo existe porque a API e o SPA compartilham origem: sem ele, `/alunos` seria ao mesmo tempo uma rota do React e um endpoint da API. Ver [decisão de arquitetura](../arquitetura/decisao-postgres.md).

| Metodo | Rota | Descricao | Permissao | Body esperado | Resposta |
| --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/login` | Autentica por e-mail e grava o cookie de sessao `polar_sessao` | Publico (rate-limit + bloqueio por tentativas) | `email`, `senha` | `user` |
| POST | `/api/auth/esqueci-senha` | Manda o link de senha nova, se a conta existir; resposta igual em todos os casos | Publico (limite por conta e IP) | `email` | `204` |
| POST | `/api/auth/redefinir-senha` | Cria a senha com o token do e-mail (uso unico, 30 min) | Publico (limite por IP) | `token`, `novaSenha` | `204` |
| POST | `/api/auth/sair` | Encerra todas as sessoes da conta e apaga o cookie | Autenticado | - | `204` |
| GET | `/api/categorias` | Categorias ativas, na ordem do formulario | Autenticado | - | `data[]` |
| GET | `/api/auth/me` | Usuario autenticado | Autenticado | - | `user` |
| POST | `/api/auth/alterar-senha` | Troca senha (politica: 8–72, sem espacos nas bordas), encerra as outras sessoes e grava um cookie novo | Autenticado | `senhaAtual`, `novaSenha` | `user` |
| GET | `/api/usuarios` | Lista usuarios sem hash | `GERENCIAR_USUARIOS` | - | `data[]` |
| POST | `/api/usuarios` | Cria usuario | `GERENCIAR_USUARIOS` | `nome`, `email`, `papel`, `senha` | `data` |
| PATCH | `/api/usuarios/:id` | Atualiza usuario (inclui inativar) | `GERENCIAR_USUARIOS` | campos parciais | `data` |
| GET | `/api/turmas` | Lista turmas | `CONSULTAR_ALUNOS` | - | `data[]` |
| POST | `/api/turmas` | Cria turma | `GERENCIAR_TURMAS` | `nome`, `anoLetivo`, `turno` | `data` |
| PATCH | `/api/turmas/:id` | Edita turma | `GERENCIAR_TURMAS` | campos parciais | `data` |
| DELETE | `/api/turmas/:id` | **Inativa** turma sem alunos ativos (nunca exclui) | `GERENCIAR_TURMAS` | - | `204` |
| GET | `/api/alunos` | Lista alunos | `CONSULTAR_ALUNOS` | - | `data[]` |
| GET | `/api/alunos/:id` | Busca aluno | `CONSULTAR_ALUNOS` | - | `data` |
| POST | `/api/alunos` | Cria aluno | `GERENCIAR_ALUNOS` | `nome`, `matricula`, `turmaId` | `data` |
| PATCH | `/api/alunos/:id` | Edita aluno | `GERENCIAR_ALUNOS` | campos parciais | `data` |
| DELETE | `/api/alunos/:id` | **Inativa** aluno preservando historico | `GERENCIAR_ALUNOS` | - | `data` |
| GET | `/api/ocorrencias` | Lista com escopo por papel: professor e funcionario veem **so as proprias**, demais veem todas | `CONSULTAR_OCORRENCIAS` | - | `data[]` |
| GET | `/api/ocorrencias/:id` | Detalhe (fora do escopo do papel → `403`) | `CONSULTAR_OCORRENCIAS` | - | `data` |
| POST | `/api/ocorrencias` | Registra ocorrencia (nasce `REGISTRADA`; autor/data do backend) | `REGISTRAR_OCORRENCIA` | `envolvidos` (lista de `{alunoId, papel}`, sem limite; `papel`: `AUTOR`, `VITIMA`, `ENVOLVIDO` ou `NAO_INFORMADO`, obrigatorio para todos quando ha mais de um e nas categorias marcadas; para um aluno so tambem vale `alunoId` com `papelAluno?`), `categoria`, `prioridade`, `descricao`, `local?`, `testemunhas?` | `data` (com `envolvidos`) |
| PATCH | `/api/ocorrencias/:id` | Edita: **so o autor, so em `REGISTRADA`**, gera historico | `REGISTRAR_OCORRENCIA` | campos parciais; `envolvidos` substitui a lista de alunos | `data` |
| PATCH | `/api/ocorrencias/:id/status` | Avanca status (coordenacao ou vice; direcao ou vice). Quem registrou recebe `403` se houver outra conta ativa da mesma funcao | Papel da etapa | `status`, `observacao?` (gravada no historico) | `data` |
| GET | `/api/ocorrencias/:id/historico` | Historico append-only | `CONSULTAR_HISTORICO` | - | `data[]` |
| PUT/PATCH | `/api/ocorrencias/:id/historico/:historicoId` | Bloqueado sempre | Autenticado | qualquer | `405` |
| GET | `/api/dashboard` | Totais por status/prioridade/categoria, **no mesmo escopo por papel da listagem** | `CONSULTAR_OCORRENCIAS` | - | totais |
| GET | `/api/relatorios/ocorrencias` | Relatorio agregado | `CONSULTAR_RELATORIOS` | - | agregacoes |
| GET | `/api/relatorios/alunos/:id` | Relatorio do aluno (reincidencia) | `CONSULTAR_RELATORIOS` | - | aluno + ocorrencias |
| GET | `/api/auditoria` | Registros filtrados e paginados, do mais novo ao mais antigo | `ACESSAR_AUDITORIA` | query: `usuarioId?`, `acao?`, `entidade?`, `entidadeId?`, `de?`, `ate?` (AAAA-MM-DD), `limite?` (ate 200), `pagina?` | `data[]`, `total`, `pagina`, `limite` |
| POST | `/api/relatorios/exportacoes` | Anota uma exportacao antes de o arquivo ser gerado | `CONSULTAR_RELATORIOS` | `formato` (csv, xlsx, pdf), `filtros?`, `completa?` (direcao e ADM) | `204`, ou `data[]` com o texto quando `completa` |
| POST | `/api/ocorrencias/:id/ciencia/novo-link` | Gera outro link de ciencia para um responsavel; o anterior dele deixa de valer | `CONSULTAR_OCORRENCIAS` (no escopo) | `alunoId?` (sem informar, o primeiro) | `data` (com `expiraEm` e `responsaveis[]`) |
| GET/POST | `/api/lgpd/solicitacoes` | Pedidos de titulares (`situacao?`, `vencendo?=1`) | `GERENCIAR_LGPD` | `tipo`, `alunoId?`, `solicitante`, `vinculo?`, `recebidaEm` | `data` |
| PATCH | `/api/lgpd/solicitacoes/:id` | Responde o pedido e, se for o caso, liga ao aluno | `GERENCIAR_LGPD` | `situacao`, `resposta?`, `alunoId?` | `data` |
| POST | `/api/publico/solicitacoes` | Pedido do titular sem login (5 por hora e por endereco) | Publico | `tipo`, `solicitante`, `contato`, `vinculo?`, `alunoInformado?`, `detalhes?` | `201`, `data.protocolo`, `data.prazoEm` |
| PUT | `/api/escola/consentimento` | Liga ou desliga o registro de consentimento | `GERENCIAR_CONFIGURACOES` | `exigido`, `termo` (20 caracteres ou mais quando exigido) | `data` |
| POST/DELETE | `/api/alunos/:id/consentimento` | Registra ou revoga o consentimento do responsavel | `GERENCIAR_ALUNOS` | - | `data` |
| POST | `/api/ocorrencias/:id/retificacoes` | Anota uma retificacao no historico, sem mudar o status (nao vale em `REGISTRADA`) | Coordenacao ou direcao (e vices) | `texto` | `201` |
| POST | `/api/ocorrencias/:id/resumo-conviva` | Texto sem nomes para colar na Conviva; fica na auditoria | Coordenacao, direcao e ADM | `comRelato?` | `data.texto` |
| GET/POST/PUT | `/api/lgpd/incidentes[/:id]` | Registro de incidentes | `GERENCIAR_LGPD` | itens do art. 48 | `data` |
| GET | `/api/lgpd/alunos/:id/exportacao` | Dados do aluno, sem nomes de terceiros | `GERENCIAR_LGPD` | - | `data` |
| POST | `/api/usuarios/encerrar-sessoes` | Derruba todas as sessoes | `GERENCIAR_USUARIOS` | - | `data.contas` |
| PUT | `/api/escola/prazo-guarda` | Prazo de guarda aplicado pela tarefa mensal | `GERENCIAR_CONFIGURACOES` | `anos` (ou null) | `data.anos` |
| GET | `/api/tarefas/prazo-de-guarda` | Tarefa do agendador | `Authorization: Bearer CRON_SECRET` | - | `data` |
| PUT | `/api/escola/aviso-responsavel` | Prioridade minima do e-mail e categoria no aviso | `GERENCIAR_CONFIGURACOES` | `prioridadeMinima`, `mostrarCategoria` | `data` |
| PUT | `/api/escola/privacidade` | Dados mostrados na pagina de privacidade | `GERENCIAR_CONFIGURACOES` | `controlador`, `controladorContato`, `encarregadoNome`, `encarregadoEmail`, `baseLegal`, `canalAtendimento` | `data` |
| GET | `/api/publico/escola` | Nome da escola e dados de privacidade | Publico | - | `data` |
| GET | `/api/categorias/todas` | Categorias, inclusive desativadas | `GERENCIAR_CONFIGURACOES` | - | `data[]` |
| POST | `/api/categorias` | Cria categoria | `GERENCIAR_CONFIGURACOES` | `nome` | `data` |
| PATCH | `/api/categorias/:id` | Ativa ou desativa categoria, ou define se ela pede o papel do aluno (um por pedido) | `GERENCIAR_CONFIGURACOES` | `ativa` ou `exigePapelAluno` | `data` |
| POST | `/api/ocorrencias/:id/ciencia/compartilhamento` | Anota o envio do link de ciencia | `CONSULTAR_OCORRENCIAS` (no escopo) | `canal` (copiar, whatsapp), `alunoId?` | `204` |
| PUT | `/api/escola/prazo-auditoria` | Prazo de guarda da auditoria, em anos | `GERENCIAR_CONFIGURACOES` | `anos` (1 a 50 ou null) | `data.anos` |
| GET | `/api/health` | Health check (tambem responde em `/health`) | Publico | - | `status`, `timestamp` |
| GET | `/api` | Identificacao da API | Publico | - | `name`, `version` |

## Codigos de erro relevantes

| Codigo HTTP | Quando |
| --- | --- |
| `400` | Validacao Zod falhou (campo ausente, descricao curta, caracteres de controle) |
| `401` | Sem cookie de sessao, sessao invalida, expirada ou encerrada |
| `403` | Papel sem permissao; leitura fora do escopo do papel (professor em ocorrencia alheia, aluno em qualquer uma); transicao por papel errado |
| `404` | Recurso inexistente |
| `405` | Tentativa de editar historico |
| `409` | Transicao invalida (pular etapa), ocorrencia encerrada, duplicata em janela curta, e-mail/matricula ja usados |
| `423` | Usuario bloqueado temporariamente por tentativas invalidas |
| `429` | Limite de pedidos excedido (login, recuperacao de senha, pedido publico e demais limites) |
