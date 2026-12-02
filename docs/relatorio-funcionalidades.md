# POLAR — Relatório de Funcionalidades do Sistema

> Atualizado em **30/11/2026** sobre a **versão 3.4.0** (`develop`, commit `c0985d2`). Levantamento feito pela leitura do código-fonte (API em `apps/api`, web em `apps/web`, banco em `database/`). Onde a documentação existente diverge do código, **vale o código**; o que falta ou diverge está na seção 12.

---

## 1. Visão geral

O **POLAR (P.O.L.A)** é um sistema de gestão de **ocorrências escolares**. Ele substitui o registro informal (papel, conversa, mensagem) por um fluxo institucional único, rastreável e auditável:

```text
Quem presencia registra → COORDENAÇÃO analisa e resolve → DIREÇÃO encerra
      (REGISTRADA)           (EM_ANALISE → RESOLVIDA)        (ENCERRADA)
```

Em torno desse núcleo há: aviso e ciência do responsável, cadastro de alunos, turmas (com virada de ano letivo), usuários, pendências, dashboard, relatórios com exportação, auditoria, configurações da escola e recursos de proteção de dados (LGPD).

| Item | Valor |
| --- | --- |
| Arquitetura | Monorepo pnpm: `apps/api` (Express 5 + TypeScript), `apps/web` (React 18 + Vite) |
| Banco | PostgreSQL (Supabase) em produção; arquivo JSON só em desenvolvimento (produção recusa subir sem PostgreSQL) |
| Versão | 3.4.0 (`GET /api`) |
| Produção | `polarescolar.vercel.app`: SPA no CDN + API como função serverless sob `/api` + Supabase |
| Telas | 8 públicas e 17 autenticadas, mais "Acesso negado" e "404" |
| Instalação no celular | PWA (manifesto e service worker). O service worker **nunca guarda respostas da API** |

---

## 2. Perfis e o que cada um pode fazer

São **sete perfis**. O vice tem as mesmas permissões do titular e age no fluxo como ele, por isso aparecem juntos. A autoridade de permissão é **sempre o backend**; a interface só esconde menus e botões.

- **Professor** e **Funcionário** (quem presencia)
- **Coordenação** e **Vice-coordenação**
- **Direção** e **Vice-direção**
- **Administração (ADM)**

| Funcionalidade | Prof./Func. | Coordenação | Direção | ADM |
| --- | :-: | :-: | :-: | :-: |
| Registrar ocorrência | ✅ | ✅ | ✅ | ✅ |
| Editar ocorrência (só o autor, só em `REGISTRADA`) | ✅ | ✅ | ✅ | ✅ |
| Ver ocorrências | só as que registrou | todas | todas | todas |
| Colocar em análise / marcar resolvida | — | ✅ | — | — |
| Encerrar ou devolver à coordenação | — | — | ✅ | — |
| Retificar o relato (depois de `REGISTRADA`) | — | ✅ | ✅ | — |
| Copiar resumo para a Conviva | — | ✅ | ✅ | ✅ |
| Link de ciência (ver, compartilhar, gerar novo) | nas que registrou | ✅ | ✅ | ✅ |
| Consultar alunos e turmas | ✅ | ✅ | ✅ | ✅ |
| Cadastrar, editar, inativar e anonimizar alunos; consentimento | — | — | — | ✅ |
| Gerenciar turmas e virar o ano | — | — | — | ✅ |
| Cadastrar, ativar e desativar usuários | — | — | — | ✅ |
| Redefinir a senha de outra conta | — | — | ✅ (menos ADM) | ✅ |
| Relatórios e exportação sem texto livre | — | ✅ | ✅ | ✅ |
| Exportação completa (descrição, local, testemunhas) | — | — | ✅ | ✅ |
| LGPD: pedidos de titulares, incidentes, exportar dados de um aluno | — | — | ✅ | ✅ |
| Encerrar todas as sessões | — | — | — | ✅ |
| Configurações da escola e categorias | — | — | — | ✅ |
| Auditoria | — | — | — | ✅ |
| Dashboard | ✅ | ✅ | ✅ | ✅ |

Observações:

- **O ADM tem todas as permissões, mas não muda o status de ocorrências.** A transição é decidida pelo *perfil* (coordenação ou direção), não pela permissão.
- **Quem registrou não analisa, resolve nem encerra a própria ocorrência** quando há outra conta ativa da mesma função (titular ou vice). Sendo a única, pode tratar, e o histórico marca "(por quem registrou)".
- Não existe perfil de aluno.
- No menu, "Turmas" aparece para coordenação e ADM; "Pendências", para coordenação e direção.

---

## 3. Autenticação e segurança de acesso

**Login** (`/login`, `POST /api/auth/login`)
- **E-mail** e senha. Conta inativa ou inexistente recebe a mesma mensagem genérica.
- **Bloqueio por conta:** 5 senhas erradas bloqueiam por 15 minutos (`423 USER_LOCKED`). Se a conta bloqueada for de administração, ela recebe um e-mail de aviso.
- **Limite de tentativas** no login: 20 por IP + e-mail e 200 por IP a cada 15 minutos (`429`). Os contadores de todo o grupo `/api/auth` ficam no banco e valem entre instâncias.

**Sessão**
- JWT (emissor `pola-api`, 8 h por padrão) em cookie `polar_sessao` **`HttpOnly`**, **`SameSite=Strict`**, restrito a `/api` e `Secure` em produção. O token não vai para o `localStorage` nem para o corpo da resposta.
- A cada requisição a conta é conferida no banco: desativar, mudar o perfil, trocar ou redefinir a senha **derrubam as sessões abertas** na hora.
- **Sair** (`POST /api/auth/sair`) encerra no servidor todas as sessões da conta. O ADM pode encerrar as de todo mundo.
- Escrita pedida por outra origem é recusada (`403`), além de `helmet`, CORS por lista (`CORS_ORIGIN`) e corpo JSON de até 1 MB.

**Senhas**
- 8 a 72 caracteres, sem espaço nas bordas nem caracteres de controle; armazenadas com **bcrypt (custo 10)**.
- **Senha provisória obriga a troca:** até trocar, a pessoa só acessa o perfil (a API responde `403 TROCA_SENHA_OBRIGATORIA` no restante).
- **Esqueci minha senha** (`/esqueci-senha`): link de uso único, válido por 30 minutos; a resposta é igual exista ou não o e-mail. Depende de servidor de e-mail e `APP_URL`.
- **Redefinição pela direção ou ADM:** gera senha provisória mostrada uma vez. Ninguém redefine a própria por essa via, e só um ADM redefine a de outro ADM.
- **Emergência:** `pnpm redefinir:senha`, rodado no servidor.
- O sistema não deixa desativar nem rebaixar o **último ADM ativo**.

**Primeiro administrador:** com `BOOTSTRAP_ADMIN_PASSWORD` definida e o e-mail (`admin@pola.local` por padrão) inexistente, o ADM é criado na subida, com troca obrigatória. Em produção, `admin123` é recusada.

**Perfil** (`/perfil`): dados da conta, troca de senha e imagem (iniciais ou avatar montado no estúdio, `/perfil/estudio`).

---

## 4. Ocorrências (núcleo do sistema)

### 4.1 Registro
Tela **Registrar ocorrência** (`/ocorrencias/nova`), em blocos: quem está envolvido (busca por nome, turma ou matrícula), o que aconteceu (categoria e descrição), prioridade e bimestre, local e testemunhas.

- **Vários alunos na mesma ocorrência**, sem limite. Cada um tem um papel: **autor, vítima, envolvido** ou não informado. Com dois ou mais, o papel de todos é obrigatório; com um só, apenas nas categorias que a escola marcar (de início, discriminação).
- Alunos precisam estar **ativos** e em turma existente; o mesmo aluno não entra duas vezes.
- **Categoria:** escolhida na lista da escola (21 iniciais, ajustáveis).
- **Descrição:** 10 a 2000 caracteres. **Local:** até 160. **Testemunhas:** até 240.
- **Prioridade:** Baixa, Média, Alta ou Urgente. **Bimestre:** 1 a 4.
- HTML é removido e caracteres de controle são rejeitados; acentuação é sempre válida.
- **Autor e data são derivados no backend.**
- **Duplicidade:** mesmos alunos, categoria, descrição e autor em menos de 5 minutos → `409`.

**Aviso antes de gravar** (`422 CONTEUDO_INADEQUADO`): se a descrição tem termos ofensivos (com sugestão de redação), ou se descrição ou testemunhas parecem ter CPF, telefone, e-mail, laudo, CID, diagnóstico ou atestado, nada é salvo até a pessoa revisar ou confirmar. A confirmação vai para a auditoria (`MODERACAO_CONFIRMADA`), com os tipos encontrados, sem o texto.

### 4.2 Máquina de estados

| De | Para | Quem |
| --- | --- | --- |
| `REGISTRADA` | `EM_ANALISE` | Coordenação ou vice |
| `EM_ANALISE` | `RESOLVIDA` | Coordenação ou vice |
| `RESOLVIDA` | `ENCERRADA` | Direção ou vice |
| `RESOLVIDA` | `EM_ANALISE` (devolução) | Direção ou vice, com **observação obrigatória** |

- Pular etapa → `409`. Perfil errado → `403`. Ocorrência `ENCERRADA` é **somente leitura** (`409`).
- Observação de até 500 caracteres em cada mudança, gravada no histórico.
- As regras são verificadas antes de gravar e **de novo dentro da transação**, contra corrida entre sessões.
- A interface pede confirmação para encerrar.

### 4.3 Edição, retificação e histórico
- **Edição** (`/ocorrencias/:id/editar`): só o autor, só em `REGISTRADA`. Muda categoria, prioridade, textos e a **lista de alunos**; o bimestre não muda. O responsável de um aluno incluído depois é avisado nesse momento.
- **Retificação** (coordenação ou direção, depois de `REGISTRADA`): texto de 10 a 500 caracteres que entra no histórico **sem apagar o original** nem mudar o status.
- **Histórico só aceita inclusões:** `PUT`/`PATCH` nele respondem `405`, e no PostgreSQL gatilhos recusam alterar, apagar ou truncar. A exceção controlada é a remoção de texto ao apagar dados pessoais.

### 4.4 Visibilidade
A mesma regra vale para listagem, acesso por id e dashboard: coordenação, direção e ADM veem tudo; professor e funcionário veem só o que registraram (ocorrência alheia → `403`).

### 4.5 Telas
- **Lista** (`/ocorrencias`; "Minhas ocorrências" para professor e funcionário): filtros por aluno, status, prioridade, categoria e bimestre, ordenação por prioridade; colunas aluno, categoria, status, prioridade, bimestre e tempo em aberto.
- **Detalhe** (`/ocorrencias/:id`): dados gerais, alunos e papéis, descrição, histórico, ações permitidas ao perfil naquele status, retificação, resumo para a Conviva, avisos enviados e ciência dos responsáveis.
- **Indicadores:** status e prioridade com texto, não só cor; tempo em aberto normal (0–3 dias), alerta (4 a 7) e crítico (8 ou mais). Encerrada não envelhece.

### 4.6 Resumo para a Conviva
Texto para colar no registro oficial da rede: categoria, data, bimestre e quantidade de alunos por papel, **sem nomes**. O relato só entra se marcado e confirmado. A cópia fica na auditoria. Não há integração automática com a Conviva.

---

## 5. Avisos e ciência do responsável

**Encaminhamentos ao registrar** (um registro por destinatário):

| Destinatário | Quando | E-mail |
| --- | --- | --- |
| Coordenação (e vices) | sempre | para cada conta ativa |
| Direção (e vices) | sempre | para cada conta ativa |
| PAET | algum aluno em turma técnica | não há: só o registro |
| Responsável de cada aluno | sempre registrado | só se o aluno tem e-mail de responsável e a prioridade alcança o mínimo da escola (padrão: **Média**) |

- E-mail real por SMTP. Sem SMTP configurado, nada sai e o resultado fica "Registrado no Polar, sem e-mail". Resultados: enviado, falhou ou não enviado.
- Os envios vão em fila (5 por vez, 10 segundos no total) dentro do pedido de registro; falha de envio **não desfaz** a ocorrência.
- O assunto do e-mail à equipe não leva o nome do aluno. Cada responsável lê **só sobre o próprio aluno**; a categoria só aparece se a escola ligar.

**Ciência** (`/ciencia/:id/:assinatura`, sem login)
- Link assinado (HMAC) por aluno, válido por **30 dias**; vencido responde `410`, adulterado ou trocado responde `404`.
- A página mostra escola, nome do aluno, data, categoria (se a escola ligar) e o contato do encarregado. O responsável confirma o recebimento, e a data fica registrada por aluno.
- Na ocorrência, a equipe pode **copiar o link**, **enviar por WhatsApp** (com confirmação; a mensagem leva só o primeiro nome) ou **gerar um novo link**, que invalida o anterior. Tudo isso é auditado.

---

## 6. Dashboard e pendências

**Dashboard** (`/`)
- Saudação, escola, perfil, data e botão "Registrar ocorrência".
- Quatro cartões: **Pendências** (coordenação e direção) ou **Total**, **Em análise**, **Graves ou urgentes** e **Encerradas**.
- Cinco ocorrências recentes, atalhos e "O que mudou" (últimas 5 linhas de histórico). Tudo no escopo do perfil.

**Pendências** (`/pendencias`, para coordenação e direção)
- Coordenação: `REGISTRADA` e `EM_ANALISE`. Direção: `RESOLVIDA`. Ficam de fora as que a própria pessoa registrou e outra precisa tratar.
- Ordenadas da mais urgente e antiga, com abas "Não vistas" e "Todas" e sino com contador. O que já foi visto fica guardado **só no navegador**.

---

## 7. Alunos

- **Lista** (`/alunos`): busca e filtro por turma, total de ocorrências e indicador de ocorrência grave por aluno.
- **Cadastro** (ADM): nome (2–120), matrícula (única), turma ativa, nome, telefone e e-mail do responsável.
- **Inativação** no lugar de exclusão; a auditoria diz se havia histórico.
- **Apagar dados pessoais** (ADM, só aluno inativo, **irreversível**): remove nome, matrícula e responsável, o consentimento e as menções em textos, históricos, pedidos e auditoria, numa transação. Os números continuam nos relatórios. Em ocorrência com vários alunos, o texto só sai inteiro quando todos forem apagados.
- **Consentimento do responsável** (desligado por padrão): quando ligado, o ADM registra ou revoga por aluno, guardando o texto do termo.
- **Ficha** (`/alunos/:id`): dados, abas **Ocorrências** (com o papel, no escopo de quem vê) e **Turmas** (por ano letivo). Direção e ADM têm "Exportar dados do aluno". A consulta da ficha é auditada.

---

## 8. Turmas, virada de ano e usuários

**Turmas** (`/turmas`; gestão só do ADM)
- Nome único, ano letivo (2000–2100), turno e tipo **Regular** ou **Técnico**. Turma técnica exige que a escola ofereça cursos técnicos, com curso da lista dela e série dentro do intervalo definido.
- Inativar não é permitido com alunos **ativos** vinculados (`409`).
- **Virar ano letivo:** escolhe origem e destino (posterior) e, para cada turma, nome ainda não usado, turno, tipo e quais alunos ativos migram. É atômico, recusa ano de destino que já tenha turmas e preserva o histórico aluno–turma por ano. A série das turmas novas é ajustada depois.

**Usuários** (`/usuarios`)
- ADM: cadastra (nome, e-mail, perfil; a senha provisória aparece uma vez), ativa e desativa.
- Direção e ADM: redefinem senhas.
- A tela avisa quando só há um administrador.

---

## 9. Relatórios

`/relatorios`, para coordenação, direção e ADM:

- **Filtros:** ano, bimestre, turma e período (com atalhos).
- **Cartões:** Total, Resolvidas, Encerradas e Categorias.
- **Gráficos** (SVG próprio): por turma, mês a mês, por status, alunos por papel no fato e categorias mais comuns.
- **Exportação:** planilha Excel, CSV e impressão/PDF. A planilha e o CSV têm **uma linha por aluno** de cada ocorrência; os totais contam a ocorrência uma vez.
- Por padrão a planilha e o CSV saem **sem descrição, local e testemunhas**. A versão completa é de direção e ADM, pede confirmação e só é liberada depois de anotada na auditoria.
- A turma de cada ocorrência vem do histórico do ano em que ela foi criada.

---

## 10. Configurações da escola e LGPD

**Configurações** (`/configuracoes`, ADM): conta; aparência (tema claro, escuro ou automático); nome da escola; cursos técnicos; aviso ao responsável (prioridade mínima e categoria); categorias (criar, desativar e exigir o papel do aluno; não se apaga nem renomeia); consentimento; dados de privacidade (controlador, encarregado, base legal, canal); prazo de guarda da auditoria e dos dados de alunos.

**Páginas públicas:** `/privacidade`, `/pedido-sobre-dados`, `/acessibilidade` e `/sobre`.

**Direitos do titular**
- Pedido sem login em `/pedido-sobre-dados`: gera protocolo e prazo, tem limite de 5 envios por hora e por endereço, armadilha contra robôs e aviso por e-mail à direção e ao ADM, sem dados pessoais.
- **Pedidos sobre dados** (`/solicitacoes`): registro, ligação ao aluno depois de confirmar quem pediu, resposta ou recusa justificada, prazo de **15 dias** e filtro dos que vencem em até 3.
- **Exportação dos dados de um aluno:** os nomes de outras pessoas cadastradas são trocados por `[terceiro]` por busca de texto, e o arquivo pede revisão antes da entrega.

**Incidentes** (`/incidentes`): registro dos itens da comunicação (art. 48) e das datas de aviso à ANPD e aos titulares.

**Prazo de guarda:** uma tarefa mensal da Vercel (dia 1) apaga os dados pessoais de alunos inativos há mais que o prazo e avisa o ADM; exige `CRON_SECRET`. Sem prazo definido, nada é apagado. O ADM também pode aplicar na hora.

Documentos para a escola avaliar ficam em `docs/lgpd/`.

---

## 11. Auditoria

Tela `/auditoria` e `GET /api/auditoria` (ADM): filtros por pessoa, ação, assunto e período, paginada (50 por página, até 200).

- Registra acessos (entrada, erro de senha, saída), senhas, usuários, alunos, turmas, ocorrências (criação, edição, status, retificação), ciência, relatórios e exportações, configurações, categorias e LGPD.
- **Leituras também:** abrir ocorrência, abrir ficha de aluno e consultar relatório (uma anotação por pessoa, registro e hora).
- Só aceita inclusões (gatilhos no PostgreSQL). Não guarda e-mails.
- O prazo de guarda é aplicado pela função `limpar_auditoria()`, que precisa estar agendada no `pg_cron`.

---

## 12. Lacunas e pontos de atenção

Verificados no código:

| # | Situação | Detalhe |
| --- | --- | --- |
| 1 | **Sem tela de edição de usuário** | A API altera nome, e-mail e perfil; a tela só cadastra, ativa/desativa e redefine senha. |
| 2 | **Tema só para o ADM** | O seletor está em Configurações; os demais perfis seguem o tema do aparelho. |
| 3 | **Leitura ampla de alunos** | Professor e funcionário consultam todos os alunos, com os dados do responsável, o total de ocorrências e o indicador de grave de toda a escola (não há restrição por turma). |
| 4 | **Sem aviso em mudança de status** | O e-mail sai no registro (e para o responsável de aluno incluído depois). Análise, resolução, devolução e encerramento não avisam. |
| 5 | **Sem reenvio de e-mail** | O que falhou ou não saiu no prazo da fila não é tentado de novo. O PAET não tem conta nem e-mail. |
| 6 | **Aviso de texto parcial** | Cobre descrição (ofensas e dados sensíveis) e testemunhas (dados sensíveis) no registro e na edição. Local, observação de status e retificação não são verificados; ali há só a orientação na tela. |
| 7 | **Local: tela e API divergem** | A tela exige; a API aceita vazio. |
| 8 | **Relatório por aluno sem tela** | `GET /api/relatorios/alunos/:id` existe e a interface não consome. |
| 9 | **Limites de requisição desiguais** | `/api/auth` e o pedido público contam no banco; configurações, categorias, LGPD, ciência e tarefas contam em memória, por instância; ocorrências, alunos, turmas, usuários, dashboard, relatórios e auditoria não têm limite próprio. |
| 10 | **RLS no banco** | O `schema.sql` liga Row Level Security em apenas 5 tabelas (tentativas de login, recuperação de senha, pedidos de titulares, incidentes e alunos da ocorrência). **Conferir no painel** a situação das demais em produção. |
| 11 | **Depende de configuração** | E-mails (SMTP e `APP_URL`), prazo de guarda (`CRON_SECRET`) e limpezas agendadas (`pg_cron`, passo 7 de `docs/deploy/supabase.md`). |
| 12 | **`docs/api/endpoints.md` incompleto** | Faltam, entre outras, avatar, `copiar-ano`, `historico-turmas`, anonimização, `notificacoes`, `movimentacoes-recentes` e a ciência pública. |
| 13 | **CI** | Dispara em `master` e `develop`, não em `release`. O comentário do roteiro ponta a ponta fala em 42 casos; hoje são 49. |
| 14 | **Pausa do Supabase** | No plano Free o banco pode pausar por inatividade. Há gravação diária pelo `pg_cron` e um alarme no GitHub, sem garantia documentada pelo provedor. |

---

## 13. Dados, banco e operação

**Tabelas** (`database/schema.sql`, idempotente): `users`, `turmas`, `alunos`, `alunos_turmas_historico`, `categorias_ocorrencia`, `ocorrencias`, `ocorrencia_alunos`, `ocorrencia_historico`, `notificacoes_ocorrencia`, `configuracoes`, `tentativas_login`, `recuperacao_senha`, `solicitacoes_titular`, `incidentes`, `audit_logs`.

**Notas e faltas foram retiradas** por decisão da escola. Em banco antigo, as tabelas saem com `database/remover-notas-faltas.sql`, rodado uma vez depois da publicação (não tem volta).

**Camada de dados:** repositórios com duas implementações (PostgreSQL com `pg` e JSON local). O schema é aplicado **manualmente** antes de publicar em `master`. Fluxo de entrega: `develop → release → master`.

**Dados de demonstração:** `pnpm seed` cria dados fictícios e quatro contas (`professor@`, `coordenacao@`, `direcao@`, `adm@escola.polar`) com a senha de `SEED_SENHA_PADRAO`. `pnpm reset:usuarios` redefine usuários.

**Erros:** `{ error: { code, message, details? } }` — `400`, `401`, `403`, `404`, `405`, `409`, `410`, `422`, `423`, `429`, `500` (sem detalhes internos).

**Qualidade:** `pnpm lint | typecheck | test | build`. O CI roda esses passos, aplica o schema num PostgreSQL 15, executa o roteiro ponta a ponta (49 casos) nos dois bancos e a auditoria de acessibilidade com axe-core em quatro larguras. Há 39 arquivos de teste na API e 40 na web.

**Deploy:** `vercel.json` envia `/api/*` à função `api/index.ts` (15 s, região `gru1`), o restante ao `index.html`, e agenda a tarefa mensal do prazo de guarda.

---

## 14. Regras de negócio inegociáveis (resumo)

1. Quatro estados, três transições para frente e a devolução da direção (com observação obrigatória), cada uma restrita a um perfil; pular etapa → `409`.
2. Professor e funcionário não mudam status e só veem o que registraram.
3. Quem registrou não trata a própria ocorrência se houver outra conta ativa da mesma função.
4. Edição: só o autor, só em `REGISTRADA`, sempre com histórico. Depois disso, só retificação.
5. Histórico e auditoria aceitam apenas inclusões.
6. Ocorrência `ENCERRADA` não muda de status nem é editada.
7. Alunos, turmas e usuários são **inativados**, não excluídos; dados pessoais de aluno inativo podem ser apagados.
8. Autor e data são derivados no backend.
9. O backend é a única autoridade de permissão.
10. Cada responsável vê só o próprio aluno.

---

*Escopo da verificação: leitura do código na `develop` (`c0985d2`). O CI desse commit terminou com sucesso e `GET /api` em produção respondeu 3.4.0 em 30/11/2026. Não executei a aplicação nem os testes na máquina para este relatório, e não conferi em produção as variáveis de ambiente, os agendamentos do `pg_cron` nem as regras de acesso do banco.*
