# Changelog

Todas as mudanças relevantes deste projeto serão documentadas neste arquivo.

O formato deste arquivo é baseado no
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Datas e conteúdo
das versões foram conferidos no histórico do Git. Cada versão tem uma
[release no GitHub](https://github.com/Origenes-System-Develop/polar/releases).

## [Não lançado]

### Adicionado

- Conta demonstração (`demo@polar.demo`, senha `demo`), com botão na tela de entrada. Roda inteira no navegador,
  com dados inventados: nada vai ao servidor nem ao banco. Troca entre professor, coordenação, direção e
  administração e tem um guia que escurece a tela, destaca o ponto da vez e explica cada passo.

## [v3.4] - 2026-11-30

**Ao atualizar uma instalação da v3.3:** aplicar o `database/schema.sql` no banco antes de publicar o código e
agendar a limpeza de `tentativas_login` e da auditoria (`docs/deploy/supabase.md`, passo 7). Quem estiver
conectado precisa entrar de novo, e quem entrava com o nome passa a entrar com o e-mail. **Só depois de
publicar**, rodar uma vez o `database/remover-notas-faltas.sql` (apaga as tabelas; não tem volta).

### Adicionado

- Vários alunos na mesma ocorrência, sem limite, cada um com o papel no fato. Com mais de um, o papel de todos
  é obrigatório. O autor pode incluir e retirar alunos enquanto a ocorrência estiver registrada.
- Cada responsável recebe o próprio aviso e link de ciência e vê só o nome do próprio aluno. Apagar os dados
  de um aluno retira as menções a ele; o texto só sai inteiro quando todos os envolvidos forem apagados.
- Planilha e CSV com uma linha por aluno e a coluna "Registro"; os totais contam a ocorrência uma vez.
- Perfis Funcionário, Vice-coordenação e Vice-direção. Funcionário registra e vê só o que registrou; os vices
  têm as mesmas permissões do titular. Coordenação e direção passam a registrar ocorrências.
- Quem registrou não analisa, resolve nem encerra a própria ocorrência quando há outra conta ativa da mesma
  função; sendo a única, pode tratar, e o histórico marca "por quem registrou".
- Campo "papel do aluno no fato" (autor, vítima, envolvido ou não informado), obrigatório na categoria de
  discriminação; o ADM escolhe em quais categorias ele é pedido. Sai nas planilhas e no arquivo do aluno.
- `scripts/e2e.mjs --url`: o roteiro ponta a ponta roda contra um ambiente de teste publicado
  (`docs/deploy/ambiente-de-teste.md`); recusa o endereço de produção.
- Acessibilidade: auditoria com axe-core no CI (28 telas em quatro janelas, falha com qualquer violação),
  roteiro manual de 20 itens e página `/acessibilidade`.
- Os testes de contrato do banco passam a rodar também no banco em arquivo.
- LGPD: pedidos de titulares com prazo de 15 dias, exportação dos dados de um aluno (sem nomes de terceiros),
  registro de incidentes, "Encerrar todas as sessões", aplicação mensal do prazo de guarda (precisa de
  `CRON_SECRET` na Vercel) e página de privacidade com controlador, encarregado, base legal, operadores e
  prazos.
- Inventário de dados e plano de incidentes em `docs/lgpd/`.
- "Esqueci minha senha" por e-mail (link de uso único, válido por 30 minutos), quando o servidor tem e-mail
  configurado; aviso por e-mail quando uma conta de administração é bloqueada.
- Pedido do titular sem login, na página `/pedido-sobre-dados`, com número do pedido, prazo, limite de cinco
  envios por hora e por endereço e aviso por e-mail à direção, sem dados pessoais. A equipe liga o pedido ao
  cadastro depois de confirmar quem pediu. Botão para exportar os dados na ficha do aluno.
- Consentimento do responsável, desligado por padrão: a escola liga em Configurações, com o texto do termo, e
  registra ou revoga na lista de alunos.
- Retificação do relato por coordenação ou direção depois que a ocorrência sai de "Registrada": entra no
  histórico, sem apagar o original.
- "Copiar resumo para a Conviva": categoria, data, bimestre e quantidade de alunos por papel, sem nomes; o
  relato só entra com confirmação. A cópia fica na auditoria.
- Contato do controlador e responsabilidades de cada agente na página de privacidade; "Alunos por papel no
  fato" nos relatórios.
- Roteiro ponta a ponta com 49 casos (dois servidores dividindo o limite de login, pedido público,
  retificação e resumo).
- `node scripts/acessibilidade.mjs <ferramentas> --teclado-e-zoom`: teclado, zoom de 200% e 400% e
  espaçamento de texto.
- Folhas do teste de usabilidade, modelo de ata e minutas (relatório de impacto, política de acesso,
  requerimento do titular e convivência com a Conviva), para a escola avaliar.
- `pnpm redefinir:senha` e o guia de recuperação de acesso; a tela de Usuários avisa quando só há um
  administrador.
- Configurações: aviso ao responsável (prioridade mínima do e-mail e categoria no aviso), categorias de
  ocorrência (criar e desativar) e dados de privacidade (controlador, encarregado, base legal e canal).
- Link de ciência com validade de 30 dias e botão "Gerar novo link"; chave própria opcional (`CIENCIA_SECRET`).
- Aviso, antes de gravar, quando o texto parece ter CPF, telefone, e-mail, laudo, CID, diagnóstico ou atestado.
- Tela de auditoria para o administrador, com filtros por pessoa, ação, assunto e período; a consulta passa a
  ser paginada.
- A auditoria registra quem abriu uma ocorrência ou a ficha de um aluno, relatórios consultados e exportados,
  o envio do link de ciência, a saída do sistema e a confirmação de texto na moderação.
- Prazo de guarda da auditoria em Configurações, aplicado uma vez por mês pelo banco.
- Sair encerra a sessão no servidor (`POST /api/auth/sair`); desativar a conta, trocar ou redefinir a senha
  e mudar o papel também derrubam as sessões abertas.
- Categorias de ocorrência lidas do banco (`GET /api/categorias`), com `ocorrencias.categoria_id`.

### Alterado

- A sessão fica em cookie `HttpOnly` e `SameSite=Strict`; o token deixa de ir no corpo da resposta, no
  cabeçalho `Authorization` e no `localStorage`. Escrita vinda de outra origem é recusada.
- Login só por e-mail.
- O assunto do e-mail à equipe deixa de levar o nome do aluno; o e-mail e a página de ciência do responsável
  deixam de mostrar a categoria (a escola pode ligar), e por padrão o responsável só é avisado a partir da
  prioridade média.
- Planilha e CSV saem sem descrição, local e testemunhas; a exportação completa é da direção e do ADM, pede
  confirmação e fica na auditoria.
- WhatsApp: pede confirmação e leva só o primeiro nome do aluno.
- Links de ciência enviados antes desta versão deixam de funcionar.
- Todos os limites de tentativas do grupo `/api/auth`, além do contador de login, passam a ser contados no
  banco e valem entre instâncias.
- O banco recusa alterar ou apagar o histórico das ocorrências e a auditoria.
- Apagar dados pessoais do aluno passa a incluir observações do histórico, os dados dos pedidos do titular,
  o consentimento e menções ao nome e à matrícula em outras ocorrências e na auditoria, numa transação só.
- A auditoria deixa de guardar o e-mail do primeiro administrador, e os e-mails antigos são removidos.

### Removido

- Notas e faltas, por decisão da escola: rotas, abas, código e tabelas. O que já estava gravado sai do banco
  com `database/remover-notas-faltas.sql`, rodado depois da publicação.

### Corrigido

- Espaçamento de texto aumentado cortava rótulos do menu; as páginas "Sobre" e "Alunos" rolavam na horizontal
  em telas de 320 px.
- `GET /api` informava a versão 3.0.0.
- Banco em arquivo: aceitava categoria repetida e omitia a data de ciência vazia, diferente do PostgreSQL.
- `pnpm reset:usuarios` falhava em base com avisos de ocorrência registrados.

## [v3.3] - 2026-11-28

### Adicionado

- Ciência do responsável: link assinado no e-mail do aviso e página pública
  `/ciencia/:id/:assinatura` com o botão "Estou ciente"; a equipe vê a data da
  confirmação e pode copiar o link ou enviá-lo pelo WhatsApp.
- Devolução pela direção: uma ocorrência Resolvida volta para Em análise, com
  motivo obrigatório.
- LGPD: página `/privacidade`; o ADM apaga os dados pessoais de aluno
  desativado e aplica o prazo de guarda em Configurações.
- A direção gera senha provisória para professores, coordenadores e outros
  diretores (não para si nem para o ADM).
- Relatórios: "Baixar CSV" e "Imprimir ou salvar PDF".
- Instalação como aplicativo (PWA): manifesto, ícones e service worker que não
  guarda dados da API.
- Tema escuro com escolha em Configurações; nome da escola e cursos técnicos
  editáveis pela administração; senha temporária gerada ao cadastrar usuário;
  relatórios do ano corrente com planilha Excel; página `/sobre`.
- Pendências: marcar tudo como visto ou não visto, e sino com painel.
- Tela de espera enquanto o app abre e estado "Carregando" com a estrela do
  Polar e linhas de esqueleto nas listas. Janelas, linhas de tabela, fila de
  pendências e cartões de resumo entram com movimento curto (só `opacity` e
  `transform`, e nada anima para quem pede movimento reduzido).
- Orientação fixa abaixo da descrição, das testemunhas e da observação de
  encaminhamento: não incluir diagnóstico, laudo, religião, origem, orientação
  sexual nem dados de outras pessoas.
- CI com PostgreSQL 15: os testes de contrato do banco e os 42 casos ponta a
  ponta (`scripts/e2e.mjs`, no banco em arquivo e no PostgreSQL) rodam em todo
  Pull Request.

### Alterado

- Layout de celular: tabelas em cartão legíveis, gaveta do menu acessível
  (foco, Esc, `aria-expanded`), alvos de toque de 44 px e áreas seguras.
- Registro de ocorrência em um único cartão; virada de ano mostra todas as
  turmas.
- Um termo só na interface: "prioridade" (selos "Prioridade baixa", "média",
  "alta" e "urgente"); sai a promessa "Leva cerca de um minuto".
- O último administrador ativo não pode ser desativado nem perder o papel de
  ADM; a tela de Usuários explica por que o botão está desabilitado.
- `pnpm reset:usuarios` recusa produção e banco fora da máquina sem
  `--confirmo-apagar-tudo` e o nome do banco digitado, e mostra quantas linhas
  vai apagar.
- E-mail: TLS obrigatório fora da porta 465.
- A auditoria de `USUARIO_CRIADO` deixa de guardar o e-mail.
- Justificativa de falta com no máximo 200 caracteres.
- README refeito com o tema da equipe Polaris: banner, passeio animado pelo
  sistema, fluxo, recursos, papéis, arquitetura e segurança desenhados em SVG
  com as cores do GitHub, nos temas claro e escuro. As imagens vêm de
  `scripts/gerar-readme.py`.

### Corrigido

- Falta repetida no mesmo dia: a API responde 409 em vez de 500 (PostgreSQL) e
  deixa de aceitar a duplicata (banco em arquivo).
- Acessibilidade: o painel de apresentação do login passa a ser alcançado pelo
  teclado; os campos da virada de ano deixam de repetir o mesmo `id`.
- Limite de requisições nas rotas de `/api/escola` (CodeQL).
- Chave faltando no `ui.css` derrubava todo o CSS em produção.
- Contraste no tema escuro: selo "Registrada" e botões secundários passam de
  6:1 (apontado pelo Lighthouse).
- `robots.txt` e `llms.txt` válidos. O Vercel devolvia a página inicial para
  qualquer caminho com ponto; agora só rotas sem ponto caem no app, e arquivo
  inexistente responde 404.

## [v3.2] - 2026-11-01

### Adicionado

- Prioridade nas ocorrências (BE-04), com filtros, ordenação, rótulos e
  validações, incluindo o nível Urgente.
- Classificação visual das ocorrências por gravidade, sempre acompanhada de
  texto e marcador (FE-12).
- Bimestre nas ocorrências, com filtro por bimestre (BE-02 e BE-03).
- Lista de tipos de ocorrência no formulário (FE-11).
- Atualização anual de turmas (BE-01).
- Tabela de ocorrências responsiva em telas pequenas (FE-07).
- Indicador do histórico de ocorrências na lista de alunos (FE-13).
- Painel de movimentações recentes no dashboard (FE-09).
- Gráficos de distribuição e evolução nos relatórios (FE-10).
- Estados vazios para alunos e turmas, e modal de confirmação.
- Conclusão do fluxo de pendências de ocorrências e turmas.
- Moderação de linguagem na descrição das ocorrências: o sistema avisa, sugere
  uma redação alternativa e preserva a decisão de quem registra (IA-01).
- Novo favicon.
- Documentação: guias práticos das tarefas, plano de testes, evidências de QA
  (acentuação, aluno e concorrência), manual do usuário, plano de manutenção,
  `CODEOWNERS` e modelos de issue e Pull Request.

### Adicionado

- Estúdio de avatar (`/perfil/estudio`): o usuário monta um personagem ou fica com as iniciais, e o escolhido aparece no menu e no painel. São mais de 260 escolhas (52 na Sala do Futuro), com 40 tons de pele, 40 cores de cabelo e de roupa e seletor livre de cor. O desenho vem do estilo Avataaars via DiceBear 9.4.3, carregado só ao abrir o estúdio (52 kB gzip). Exige rodar `database/schema.sql` antes do deploy (coluna `users.avatar`).

### Alterado

- Identidade visual da Sala do Futuro: Open Sans hospedada no projeto, botões em
  pílula, cartões com linha colorida na base, menu lateral e topo no estilo dela,
  contraste conferido por script (os cinzas dela foram escurecidos). Animações
  curtas só com CSS e respeito a `prefers-reduced-motion`.
- Registrar ocorrência: busca de aluno; categoria, prioridade e bimestre em botões
  de toque (prioridade e bimestre sem valor inicial); turma mostrada em texto; aviso
  "Ocorrência registrada" com atalho para registrar outra.
- Painel e lista: o cartão de pendências abre a lista já filtrada, a linha inteira
  abre a ocorrência, encerrar pede confirmação e, depois de mudar o status, o aviso
  oferece a próxima pendência.

- Marcas oficiais do Polar (menu, login, favicon) e da equipe Polaris (rodapé), com animação curta ao aparecer e no hover. Botão de recolher o menu dentro da barra lateral, com transição suave e preferência lembrada.
- Revisão visual e de texto mantendo a identidade atual: login sem gradiente, fonte Public Sans carregada de verdade, nome Polar em todas as telas, status e perfis com nome legível em vez do valor interno, acentos em toda a interface e textos diretos. Guia em `docs/frontend/guia-de-voz.md`, com teste que barra travessão, exclamação e frases de folheto.
- Função da API executada na região de São Paulo (`gru1`) na Vercel.
- Produção migrada para novas contas da Vercel e do Supabase.

### Corrigido

- Segurança de sessão: o limite de tentativas de login passou a contar por IP e
  e-mail (uma conta não tranca a escola inteira) e a usar o IP real do cliente
  atrás da Vercel; erros e falhas de e-mail deixam de gravar e-mails nos logs; o
  401 limpa também o usuário guardado no navegador.
- Conta com senha provisória só consegue trocar a senha (nova tela Meu perfil)
  antes de usar o sistema, como a documentação de LGPD já descrevia. A troca
  devolve uma sessão nova.
- Data do histórico exibida em `pt-BR` e nome do usuário no histórico.
- Exibição e filtro de ocorrências por bimestre.
- Migração do campo `bimestre` em bancos existentes e cálculo do bimestre de
  registros legados.
- Condição de corrida na alteração de status e na edição das ocorrências: o
  status passa a ser revalidado dentro da transação.
- Leitura do banco JSON a partir da raiz do repositório e mensagem real de erro
  `401` no login.
- Senha de demonstração removida do `README.md` e do script de concorrência.
- Falhas do servidor e de servidor inativo.

## [v3.1] - 2026-07-31

### Adicionado

- Link de acesso ao sistema em produção.

### Alterado

- Banco de dados migrado de MySQL para PostgreSQL/Supabase e deploy migrado
  para a Vercel, com a API como função serverless.
- Interface alinhada à referência visual da Sala do Futuro, com guia visual
  atualizado.
- Limpeza da arquitetura do projeto.

### Corrigido

- Erro `ERR_REQUIRE_ESM` e escopo ESM da função serverless da Vercel.
- Escolha do runtime Node pela Vercel.
- Conexão TLS com o Supabase, confiando na autoridade certificadora raiz.
- Erro `500` no servidor.

## [v3.0] - 2026-07-28

### Adicionado

- Reconstrução do POLAR como versão 3, com MySQL, regras de negócio fechadas e
  deploy.

### Alterado

- Reset geral do repositório para a reta final da apresentação.

### Corrigido

- Registro do stack trace em erros `500` não tratados.
- Configuração do `rootDir` do TypeScript para gerar o `server.js` no `dist`.

## [v2.0] - 2026-05-24

### Adicionado

- Novo sistema em TypeScript, organizado como monorepo com `apps/api` e
  `apps/web`.

### Alterado

- Código legado arquivado na pasta `legado`.

### Removido

- Artefatos de build da branch de refatoração.

## [v1.0] - 2026-04-29

### Adicionado

- Primeira versão funcional do POLAR: backend em Python e Node.js com
  cadastro de alunos, salas, notas, faltas e ocorrências, e autenticação.
- Hash de senhas, identificadores e normalização dos dados.
- Interface em HTML com JavaScript, aba de notificações, perfil e relatório.
- Estrutura de testes do backend.
- Migração do backend para o Supabase (PostgreSQL), registrada em 01/05/2026.

### Corrigido

- Diversos ajustes na API e na execução dos serviços Python (`runPython`).

[Não lançado]: https://github.com/Origenes-System-Develop/polar/compare/v3.4...develop
[v3.4]: https://github.com/Origenes-System-Develop/polar/releases/tag/v3.4
[v3.3]: https://github.com/Origenes-System-Develop/polar/releases/tag/v3.3
[v3.2]: https://github.com/Origenes-System-Develop/polar/releases/tag/v3.2
[v3.1]: https://github.com/Origenes-System-Develop/polar/releases/tag/v3.1
[v3.0]: https://github.com/Origenes-System-Develop/polar/releases/tag/v3.0
[v2.0]: https://github.com/Origenes-System-Develop/polar/releases/tag/v2.0
[v1.0]: https://github.com/Origenes-System-Develop/polar/releases/tag/v1.0
