# Inventário de dados pessoais do Polar

Base para o relatório de impacto (LGPD, art. 38). Tirado do `database/schema.sql` e do código. **Não é o relatório:** a análise de riscos e a aprovação cabem à controladora (escola ou Secretaria da Educação).

## Como os dados são coletados e protegidos

- **Coleta:** digitados pela equipe da escola no sistema. Alunos e responsáveis não têm conta; o responsável confirma a ciência por um link, e qualquer pessoa pode enviar um pedido sobre os dados pela página pública.
- **Segurança:** sessão em cookie `HttpOnly` revogável; senhas com bcrypt; permissões por perfil no servidor; histórico e auditoria só com inclusões, garantidos no banco; HTTPS; limite de tentativas. Detalhes em [segurança e LGPD](../seguranca-e-lgpd.md).
- **Operadores:** Vercel (publicação), Supabase (banco) e o provedor de e-mail da escola. Banco e função em São Paulo; empresas estrangeiras.

## Onde está cada dado

| Onde | Dados | Titular | Quem acessa | Eliminação |
| --- | --- | --- | --- | --- |
| `users` | Nome, e-mail, resumo da senha, perfil, imagem de perfil, último acesso | Equipe | ADM (cadastro); a própria pessoa | Não há; a conta é desativada |
| `alunos` | Nome, matrícula, turma; nome, telefone e e-mail do responsável; consentimento (data, quem registrou, termo), quando a escola exige | Aluno e responsável | Todos os perfis (nome, matrícula, turma); ADM (cadastro) | Anonimização |
| `alunos_turmas_historico` | Turmas do aluno por ano | Aluno | Quem consulta a ficha | Fica, ligado ao registro anonimizado |
| `ocorrencias` | Categoria, prioridade, bimestre, descrição, local, testemunhas | Alunos envolvidos e pessoas citadas | Autor, coordenação, direção, ADM | Texto apagado quando todos os envolvidos são anonimizados; antes disso, só as menções ao nome e à matrícula são trocadas, nesta e em outras ocorrências |
| `ocorrencia_alunos` | Alunos de cada ocorrência, papel no fato e ciência do responsável | Aluno e responsável | Autor, coordenação, direção, ADM | Fica, ligado ao registro anonimizado |
| `ocorrencia_historico` | Ação, observação, autor, data | Aluno, equipe | Coordenação, direção, ADM, autor | Observações apagadas na anonimização |
| `notificacoes_ocorrencia` | Perfil do destinatário e resultado do envio (sem endereço) | Equipe e responsável | Quem vê a ocorrência | Não é apagado; sem dado pessoal direto |
| `solicitacoes_titular` | Pedido, quem pediu, relação, contato, nome do aluno informado, detalhes, resposta | Titular ou representante | Direção e ADM | Na anonimização do aluno ligado, nome, contato, aluno informado e detalhes são removidos; menções a ele em outros pedidos são trocadas |
| `incidentes` | Descrição do incidente e comunicações | Variável | Direção e ADM | Guardado como registro |
| `audit_logs` | Quem fez o quê e quando, com identificadores | Equipe | ADM | Prazo definido em Configurações (tarefa mensal) |
| `tentativas_login` | Resumo SHA-256 de IP e e-mail, contagem | Quem tenta entrar | Ninguém pela interface | Diária |
| `recuperacao_senha` | Resumo do token de recuperação | Equipe | Ninguém pela interface | No uso ou no próximo pedido |
| E-mails | Nome do aluno, data e, se ligado, categoria (responsável); nome, categoria, prioridade (equipe) | Aluno | Provedor de e-mail | Fora do sistema |
| Planilha, CSV e arquivo do aluno | Nome e registros; texto livre só na exportação completa | Aluno e terceiros | Quem exporta | Fora do sistema: apagar depois do uso |

As tabelas `notas` e `faltas`, de versões anteriores, saem do banco com `database/remover-notas-faltas.sql`. Até lá, o sistema não as lê.

## Decisão sobre o acesso do administrador (29/11/2026)

O administrador continua lendo a descrição, o local e as testemunhas das ocorrências, porque a conta é usada por alguém da coordenação. Se a conta passar a outra função, a decisão precisa ser revista.

## Dados sensíveis (art. 5º, II)

O sistema não pede dados sensíveis, mas eles podem aparecer nos campos livres e na categoria "Discriminação (racismo, homofobia etc.)", que pede o papel do aluno no fato (autor, vítima ou envolvido). Controles: orientação fixa abaixo dos campos, aviso quando o texto parece ter dado de saúde ou identificação, categoria fora do e-mail do responsável por padrão e texto fora das exportações por padrão.
