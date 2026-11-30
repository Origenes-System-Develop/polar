# Roteiro manual de acessibilidade

Executar antes de cada versão, nas telas: entrada, registrar ocorrência, lista, detalhe (tratar um caso), histórico do aluno, usuários e configurações. A auditoria automática (`scripts/acessibilidade.mjs`) não substitui este roteiro. Anotar **Sim**, **Não** ou **Não se aplica** e o que travou.

Ferramentas gratuitas: NVDA (Windows) com Firefox ou Chrome; VoiceOver (iPhone) ou TalkBack (Android).

| # | O que conferir | Como | WCAG | Resultado |
| --- | --- | --- | --- | --- |
| 1 | Todas as ações funcionam só pelo teclado | Tab, Shift+Tab, Enter, Espaço, setas | 2.1.1 | |
| 2 | A ordem do foco segue a leitura da tela | Percorrer com Tab | 2.4.3 | |
| 3 | O foco está sempre visível | Percorrer com Tab, nos dois temas | 2.4.7 | |
| 4 | O foco não fica escondido atrás de barra ou janela | Percorrer em janela baixa | 2.4.11 | |
| 5 | Nenhum lugar prende o foco | Entrar e sair de menus, listas e calendário | 2.1.2 | |
| 6 | Janelas abrem com foco dentro, fecham com Esc e devolvem o foco | Abrir e fechar cada janela | 2.4.3 | |
| 7 | Cada campo é anunciado com seu nome | Leitor de tela nos formulários | 1.3.1, 4.1.2 | |
| 8 | Erros de formulário são anunciados e dizem como corrigir | Enviar vazio com leitor de tela | 3.3.1, 3.3.3 | |
| 9 | Botões e links dizem o que fazem fora de contexto | Lista de botões do leitor de tela | 2.4.4 | |
| 10 | Opções de escolha dizem se estão marcadas | Categoria, prioridade, bimestre | 4.1.2 | |
| 11 | Listas de seleção anunciam a opção ativa | Abrir e escolher com leitor de tela | 4.1.2 | |
| 12 | Sucesso, carregamento e mudança de status são anunciados | Registrar e mudar status | 4.1.3 | |
| 13 | Tabelas anunciam cabeçalho e célula, no computador e no celular | Leitor de tela na lista | 1.3.1 | |
| 14 | Títulos e regiões permitem navegar | Atalhos de títulos e regiões | 1.3.1, 2.4.6 | |
| 15 | Zoom de 200% sem perder conteúdo | Ctrl e + | 1.4.4 | |
| 16 | Largura de 320 px (zoom de 400%) sem rolagem horizontal | Zoom ou janela estreita | 1.4.10 | |
| 17 | Texto com mais espaçamento não se sobrepõe | Folha de estilo de espaçamento (linha 1,5; letras 0,12em) | 1.4.12 | |
| 18 | Nada depende só de cor | Ver em escala de cinza | 1.4.1 | |
| 19 | Contraste do texto sobre o gradiente da entrada e nos selos | Medidor de contraste | 1.4.3 | |
| 20 | Alvos de toque confortáveis no celular | Usar com o dedo | 2.5.8 | |

Registro da execução: data ______, versão ______, quem conferiu ______, aparelho e leitor de tela ______.

## Conferências automáticas (29/11/2026)

Não substituem a execução acima, que continua em branco.

| Conferência | Resultado | Itens do roteiro que ela ajuda |
| --- | --- | --- |
| `scripts/acessibilidade.mjs` (axe-core, regras A e AA) | 112 de 112 verificações sem violação | Parte dos itens 7, 10, 19 e 20 |
| `scripts/acessibilidade.mjs <ferramentas> --teclado-e-zoom`, em 1366, 683 e 320 px | 84 de 84 sem problema | 16 e 17; parte dos itens 1, 3, 5 e 15 |

O modo de teclado e zoom confere rolagem horizontal, texto cortado com espaçamento aumentado e, só na janela de computador, se o Tab alcança elementos visíveis, com foco indicado e sem ficar preso. Ele não confere a ordem de leitura, Esc e setas, leitor de tela, cor nem toque.

## Teste com pessoas

Convidar, com consentimento, estudantes ou profissionais que usem tecnologia assistiva e observar as tarefas do manual do usuário. Registrar o que travou. Depende da escola.
