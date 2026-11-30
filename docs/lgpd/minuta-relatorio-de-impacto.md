# Relatório de impacto à proteção de dados (minuta)

> **Minuta sem validade.** Preparada pela equipe do projeto a partir do código. A análise e a aprovação cabem à controladora (LGPD, art. 38), com o encarregado. Os níveis de risco abaixo são uma proposta para discussão.

| Campo | Preenchimento |
| --- | --- |
| Controladora | ______________________ (a definir com a Secretaria da Educação) |
| Encarregado | ______________________ |
| Base legal | ______________________ |
| Versão do sistema avaliada | ______ |
| Quem elaborou e quem aprovou | ______________________ |
| Data e próxima revisão | ______ |

## 1. O tratamento

- **Finalidade:** registrar, acompanhar e comprovar ocorrências disciplinares e pedagógicas, e dar ciência ao responsável.
- **Titulares:** estudantes (em regra, crianças e adolescentes), responsáveis, equipe da escola e pessoas citadas nos relatos.
- **Fora do tratamento:** notas, faltas, boletim e conta de acesso para estudantes ou responsáveis.

## 2. Tipos de dados

A lista por tabela, com quem acessa e como se elimina, está no [inventário de dados](inventario-de-dados.md). Dados sensíveis não são pedidos, mas podem aparecer nos campos de texto livre e na categoria de discriminação.

## 3. Coleta e segurança

- A equipe da escola digita os dados. O responsável só confirma a ciência por um link com prazo de 30 dias. Há um formulário público para pedidos de titulares.
- Sessão em cookie `HttpOnly` revogável (8 horas); senhas com bcrypt; permissões conferidas no servidor.
- Histórico e auditoria aceitam só inclusões, garantidos no banco; exceções controladas para anonimização e limpeza por prazo.
- Limite de tentativas contado no banco, bloqueio de conta por 15 minutos depois de 5 senhas erradas, HTTPS.
- Texto livre fora das exportações por padrão; categoria fora do aviso ao responsável por padrão.

## 4. Compartilhamento

| Quem recebe | O quê | Situação do contrato |
| --- | --- | --- |
| Vercel (publicação) | Pedidos e respostas em trânsito | A verificar |
| Supabase (banco) | Banco de dados | A verificar |
| Provedor de e-mail | Nome do aluno, data e, se ligado, categoria | Provedor a definir |
| Conviva SP | Só o que a equipe copiar e colar | [Regra de convivência](../guias/minuta-convivencia-conviva.md) |

Banco e função ficam em São Paulo, mas as empresas são estrangeiras (art. 33: escolher a hipótese aplicável).

## 5. Riscos e medidas

| Risco | Probabilidade (proposta) | Impacto (proposto) | O que o sistema faz | O que falta |
| --- | --- | --- | --- | --- |
| Pessoa sem direito lê ocorrências | Baixa | Alto | Perfis, escopo por autor, auditoria de leitura e exportação | Revisão periódica das contas |
| Conta usada por outra pessoa | Média | Alto | Bloqueio, limite de tentativas, troca obrigatória de senha provisória | [Política de acesso](minuta-politica-de-acesso.md); segunda etapa de entrada não existe |
| Dado sensível ou de terceiro no texto livre | Média | Alto | Orientação na tela, aviso, troca de menções na anonimização | Treinamento; o aviso não reconhece todo dado sensível |
| Arquivo exportado circula fora do sistema | Média | Alto | Texto completo só para direção e administração, registrado na auditoria | Regra de guarda e descarte dos arquivos |
| Link de ciência chega à pessoa errada | Média | Médio | Prazo, revogação, confirmação antes do envio por WhatsApp, página sem relato | Conferir os contatos no cadastro |
| Guarda por tempo maior que o necessário | Média | Médio | Anonimização manual e por prazo | Definir o prazo; ligar a tarefa mensal |
| Registro alterado ou apagado | Baixa | Alto | Gatilhos no banco | Quem administra o banco consegue desligá-los: limitar essas contas |
| Perda do banco | Média | Alto | Nenhuma cópia automática no plano gratuito | Rotina de cópia e teste de restauração |
| Serviço fora do ar (pausa do plano gratuito) | Média | Médio | Chamada periódica ao sistema | Plano pago ou aceite formal do risco |
| Pedido falso pelo formulário público | Média | Médio | Limite por endereço; resposta só depois de confirmar a identidade | Procedimento de confirmação |

## 6. Conclusão da controladora

Riscos aceitos, medidas exigidas antes do uso com dados reais, prazos e responsáveis:

______________________________________________________________________

Aprovação: ______________________  Data: ____/____/______
