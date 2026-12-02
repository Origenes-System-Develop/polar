# Declaração de Uso de IA no Projeto POLAR

Atualizada em 1º de dezembro de 2026, referente à versão 3.4.

## Por que este documento existe

Transparência sobre o uso de inteligência artificial é princípio central das regulações estudadas no curso: **EU AI Act** (obrigações de transparência), **PL 2338/2023** (marco legal brasileiro de IA) e **NIST AI Risk Management Framework** (governança e prestação de contas). Este documento aplica esses princípios ao próprio processo de desenvolvimento do TCC: declara onde a IA foi usada, como, e onde ela **não** foi usada.

## Onde a IA foi usada

| Área | Como | Controle |
| --- | --- | --- |
| Código (backend e frontend) | Assistentes de código (Claude, Codex e ChatGPT) geraram, refatoraram, revisaram e corrigiram partes do sistema a partir das especificações e dos pedidos da equipe | Verificações automáticas no CI (lint, typecheck, testes, roteiro ponta a ponta, acessibilidade e build) e entrada, na maior parte, por pull request |
| Testes | Assistentes escreveram testes automatizados e roteiros ponta a ponta e executaram verificações | Resultados reproduzíveis pelos comandos do repositório e pelo CI |
| Documentação e TCC | Pesquisa de fontes, organização, redação, revisão e montagem de documentos, do trabalho escrito e de materiais de apresentação | Conferência com o código e com as fontes citadas; decisões e aprovação são da equipe |
| Documentos sobre a equipe | Montagem de formulários e consolidação das respostas sobre papéis e contribuições, com nomes e respostas dos integrantes | Conteúdo baseado nas respostas e no histórico do Git |
| Vídeos de divulgação | Produção assistida, com narração em voz sintética (serviço de voz da Microsoft) no vídeo-convite | Texto e versão final aprovados pela equipe |
| Estudo | Explicação de conceitos (Git Flow, normalização, JWT) para nivelamento dos membros | Estudo individual |

## Onde a IA NÃO é usada

- **Dentro do produto:** o POLAR não embarca nenhum modelo de IA. Nenhuma decisão sobre aluno é automatizada: o registro, a classificação, a priorização e o encerramento são atos de pessoas da escola. O aviso sobre linguagem ofensiva e dados pessoais no texto usa listas e padrões fixos, não um modelo, e quem decide se grava é a pessoa.
- **Sobre dados reais de alunos:** o sistema não foi usado com dados reais, e os dados de demonstração e de teste são fictícios.

## Posição metodológica

A IA foi usada como ferramenta de desenvolvimento e executou tarefas extensas, não apenas sugestões pontuais. A equipe responde pelo que foi entregue: requisitos, decisões de arquitetura e aprovação das mudanças. As mudanças ficam rastreáveis no Git (commits, pull requests e as decisões em `docs/arquitetura/`).

Uma verificação automatizada não equivale a teste com usuários. O teste de usabilidade, o teste com leitor de tela e o roteiro de aceitação manual no endereço publicado são atividades de pessoas e só contam quando houver registro de quem executou.

## Riscos considerados e mitigação

| Risco | Mitigação |
| --- | --- |
| Código gerado com defeito sutil | Testes de unidade e de integração, roteiro ponta a ponta nos dois bancos e CI em pull requests e nos ramos principais |
| Dependência da ferramenta | Documentação do sistema e do código para permitir manutenção sem IA |
| Informação inventada em documentos | Afirmações técnicas conferidas com o código e o banco; o que não tem prova é declarado como não verificado |
| Autoria pouco clara | Esta declaração e o histórico do repositório |
| Vazamento de dados nas ferramentas | Regra de não colar credenciais nem dados reais de alunos em ferramentas de IA |
