# GLOSSÁRIO DO SISTEMA POLAR

**Documento de referência para o Trabalho de Conclusão de Curso (TCC)**

**POLAR**  
Sistema institucional para registro, acompanhamento, resolução e encerramento de ocorrências escolares.

**Versão do sistema:** 3.4 (atualizado em 1º de dezembro de 2026)  
**Finalidade:** padronizar conceitos, perfis, estados e regras do sistema

## 1. Apresentação

Este glossário reúne os principais termos, conceitos e regras utilizados no desenvolvimento do POLAR. Seu objetivo é garantir uma linguagem única em toda a documentação do projeto, evitando ambiguidades na descrição das funcionalidades e do fluxo institucional de ocorrências.

O POLAR foi concebido para substituir registros informais e dispersos de ocorrências disciplinares e pedagógicas por um processo digital, rastreável e baseado em permissões.

### Fluxo oficial

**Quem presencia REGISTRA → COORDENAÇÃO analisa e resolve → DIREÇÃO encerra**

## 2. Glossário de termos

### Aluno
Estudante cadastrado no sistema. Não tem conta de acesso.

### Anonimização
Remoção irreversível dos dados que identificam um aluno inativo: cadastro, responsável, textos das ocorrências, observações do histórico, pedidos ligados a ele e menções ao nome e à matrícula. A busca no texto não encontra apelidos nem abreviações.

### Ocorrência
Registro institucional de um fato disciplinar ou pedagógico que envolve um ou mais alunos. Contém categoria, prioridade, bimestre, descrição, local, testemunhas, autor, data e status. O termo oficial é “ocorrência”; não usar “chamado”, “ticket” ou “tarefa”.

### Papel do aluno no fato
Indica se o aluno foi **autor**, **vítima** ou **envolvido**, ou se o papel não foi informado. É obrigatório quando há mais de um aluno e nas categorias marcadas pela escola.

### Histórico da ocorrência
Registros gerados a cada ação relevante sobre a ocorrência. Aceita apenas inclusões: a API não edita, e o banco recusa alterar ou apagar, com exceções controladas para a anonimização.

### Histórico por aluno
Visão das ocorrências de um aluno ao longo do tempo, que permite à gestão identificar reincidências.

### Reincidência
Repetição de ocorrências envolvendo o mesmo aluno.

### Fluxo institucional
Sequência obrigatória de responsabilidades: o registro, a análise e a resolução pela coordenação e o encerramento pela direção. Nenhuma etapa pode ser pulada.

### Separação de funções
Quem registrou uma ocorrência não a analisa, resolve nem encerra quando há outra conta ativa da mesma função. Sendo a única, pode tratá-la, e o histórico marca “por quem registrou”.

### Estado (status)
Situação da ocorrência no fluxo. Há quatro estados: **REGISTRADA, EM_ANALISE, RESOLVIDA e ENCERRADA**.

### REGISTRADA
Estado inicial de toda ocorrência. O autor ainda pode editá-la.

### EM_ANALISE
A coordenação assumiu a análise.

### RESOLVIDA
A coordenação concluiu o tratamento. Ainda não está encerrada.

### ENCERRADA
Estado final, aplicado pela direção. O relato e o status não mudam mais, salvo a anonimização.

### Transição de estado
Mudança controlada de um estado para outro:

- **REGISTRADA → EM_ANALISE** (coordenação)
- **EM_ANALISE → RESOLVIDA** (coordenação)
- **RESOLVIDA → ENCERRADA** (direção)
- **RESOLVIDA → EM_ANALISE** (devolução pela direção, com motivo)

### Devolução
Retorno de uma ocorrência resolvida para análise, feito pela direção. O motivo é obrigatório.

### Retificação
Correção do relato anotada pela coordenação ou pela direção depois que a ocorrência sai de REGISTRADA. Entra no histórico sem apagar o original.

### Observação
Texto opcional registrado nas mudanças de status. É obrigatório apenas na devolução.

### Ciência do responsável
Confirmação de que o responsável recebeu o aviso, feita por um link próprio, sem conta.

### Link de ciência
Endereço assinado, válido por 30 dias, que pode ser gerado de novo. Mostra a escola, o próprio aluno e a data; a categoria só aparece se a escola ligar a opção, e a descrição nunca aparece.

### Prioridade
Urgência da ocorrência: **BAIXA, MEDIA, ALTA e URGENTE**.

### Categoria
Tipo da ocorrência, escolhido entre as categorias ativas da escola. O sistema começa com 21.

### Bimestre
Período letivo (1º a 4º) ao qual a ocorrência é associada.

### Descrição
Relato do fato, com pelo menos 10 e no máximo 2.000 caracteres.

### Relato
Conjunto dos textos livres da ocorrência: descrição, local, testemunhas e observações.

### Moderação de texto
Aviso mostrado antes de gravar quando o texto tem termo de uma lista de ofensas ou parece conter dado pessoal ou de saúde. A pessoa decide, e a confirmação fica na auditoria.

### Autor da ocorrência
Usuário que fez o registro. O servidor o identifica pela sessão.

### Data do registro
Data e horário definidos pelo servidor.

### Rastreabilidade
Capacidade de saber o que foi feito, por quem e quando.

### Append-only
Modelo em que registros só podem ser acrescentados.

### Auditoria
Registro das ações no sistema, como entradas, consultas, mudanças, exportações e compartilhamento de links. É consultada pelo ADM.

### Perfil (papel)
Conjunto de permissões da conta.

### RBAC
Controle de acesso baseado em papéis. As permissões são aplicadas no servidor; esconder um botão na tela não é medida de segurança.

### Professor
Registra ocorrências, consulta as próprias e as edita enquanto REGISTRADA, e consulta alunos. Não muda status nem vê registros de colegas.

### Funcionário
Profissional que presencia fatos na escola. Tem as mesmas permissões do professor.

### Coordenador e Vice-coordenador
Registram, veem todas as ocorrências, iniciam a análise, resolvem, retificam e emitem relatórios. Não encerram.

### Diretor e Vice-diretor
Registram, veem todas, encerram ou devolvem, retificam, emitem relatórios e a exportação completa, atendem pedidos sobre dados, registram incidentes e geram senha provisória. Não analisam nem resolvem.

### ADM
Gerencia usuários, turmas, alunos, categorias, configurações e auditoria; lê as ocorrências, pode registrar, emite relatórios e atende pedidos sobre dados. Não muda status nem edita ocorrências de outras pessoas.

### Usuário
Conta de acesso de um profissional da escola. Alunos e responsáveis não têm conta.

### Sessão
Período autenticado, mantido por um cookie que scripts da página não leem. Vence em 8 horas e pode ser encerrado pelo servidor.

### JWT
Token assinado usado dentro do cookie de sessão.

### Senha em hash
A senha original não é guardada no banco; guarda-se um resumo gerado com bcrypt.

### Senha provisória
Senha gerada para o primeiro acesso ou a recuperação, trocada obrigatoriamente antes de usar o sistema.

### Dashboard
Painel com indicadores do sistema.

### Relatórios
Consultas e exportações das ocorrências. Planilhas e CSV saem sem descrição, local e testemunhas.

### Exportação completa
Exportação com os textos, restrita à direção e ao ADM, com confirmação e registro na auditoria.

### Pedido do titular
Solicitação sobre dados pessoais (LGPD), feita na escola ou pela página pública, com prazo de 15 dias.

### Incidente
Dado pessoal visto, copiado, alterado ou perdido por quem não deveria. O sistema mantém um registro dos incidentes.

### Prazo de guarda
Tempo definido pela escola para manter os dados antes da anonimização ou da limpeza da auditoria.

### Consentimento
Registro opcional do consentimento do responsável, desligado por padrão. Não define sozinho a base legal do tratamento.

### Controlador, operador e encarregado
Termos da LGPD: quem decide sobre o tratamento; quem trata em nome de quem decide; e quem faz a comunicação com os titulares e com a autoridade nacional. No POLAR, o controlador e o encarregado dependem de definição da escola ou da rede.

### Resumo para a Conviva
Texto copiado pela coordenação ou pela direção para colar na Plataforma Conviva SP. Não há integração entre os sistemas.

### Cadastro
Inclusão de usuários, turmas e alunos por usuários autorizados.

### Sem auto-cadastro
Ninguém cria a própria conta.

### Segurança por padrão
Acesso não permitido de forma explícita é negado.

### Backend
Parte do sistema que processa regras, autenticação, permissões, validações e gravação dos dados.

### Zod
Biblioteca de validação das entradas.

### PostgreSQL
Banco de dados relacional da versão publicada.

### Persistência
Capacidade de manter os dados depois de reiniciar a aplicação.

### MVP
Produto Mínimo Viável: o primeiro conjunto de funções indispensáveis do projeto.

### Definition of Done
Uma função está pronta quando funciona pela interface, grava no banco, respeita as permissões e aparece corretamente nas listagens.

### Critério de aceite
Condições para validar uma entrega. O roteiro principal do MVP tem seis passos:

1. login do professor;
2. registro da ocorrência;
3. visualização pela coordenação;
4. resolução pela coordenação;
5. encerramento pela direção;
6. conferência do histórico com autores e datas.

### Sistema institucional
Característica que diferencia o POLAR de um sistema de chamados: ele representa um processo da escola, com responsabilidades, etapas e encerramento.

## 3. Matriz resumida de perfis e permissões

| Perfil | Principais permissões | Restrições principais |
|---|---|---|
| **PROFESSOR e FUNCIONARIO** | Registrar; consultar e editar as próprias em REGISTRADA; consultar alunos. | Não mudam status; não veem registros de colegas; não emitem relatórios. |
| **COORDENADOR e VICE_COORDENADOR** | Registrar; ver todas; analisar; resolver; retificar; relatórios. | Não encerram nem devolvem. |
| **DIRETOR e VICE_DIRETOR** | Registrar; ver todas; encerrar ou devolver; retificar; relatórios; exportação completa; pedidos sobre dados; incidentes; senha provisória. | Não analisam nem resolvem. |
| **ADM** | Cadastros, configurações, auditoria, relatórios, pedidos sobre dados, senha provisória e leitura das ocorrências. | Não muda status; não edita ocorrência de outra pessoa. |

Ninguém edita o histórico nem gera senha provisória para si mesmo. A direção não gera senha para contas de ADM.

## 4. Máquina de estados

| Estado | Significado | Próxima ação permitida |
|---|---|---|
| **REGISTRADA** | Criada, aguardando análise. | Coordenação: → EM_ANALISE |
| **EM_ANALISE** | Em análise. | Coordenação: → RESOLVIDA |
| **RESOLVIDA** | Tratamento concluído. | Direção: → ENCERRADA, ou devolver → EM_ANALISE com motivo |
| **ENCERRADA** | Encerramento formal. | Nenhuma mudança de status. |

## 5. Regras essenciais

1. A autenticação usa sessão em cookie revogável e senhas com bcrypt.
2. As permissões são aplicadas no servidor.
3. Usuários, turmas e alunos são cadastrados por pessoas autorizadas e são desativados, não excluídos.
4. Uma ocorrência exige ao menos um aluno ativo e com turma, categoria, prioridade, bimestre e descrição; a interface também exige o local.
5. Toda ocorrência nasce REGISTRADA, com autor e data definidos pelo servidor.
6. Há quatro estados e quatro transições; nenhuma etapa pode ser pulada.
7. O histórico aceita apenas inclusões; tentar editá-lo pela API resulta em HTTP 405.
8. Em uma ocorrência ENCERRADA, o relato e o status não mudam, salvo a anonimização.
9. Registro idêntico do mesmo autor, para o mesmo aluno e a mesma categoria, em até cinco minutos, é recusado.
10. Em produção, os dados são gravados em PostgreSQL.
11. As entradas são validadas com Zod.

## 6. Termos que devem ser evitados

| Evitar | Usar no lugar |
|---|---|
| Chamado | Ocorrência |
| Ticket | Ocorrência |
| Tarefa | Ocorrência |
| Em atendimento | Usar apenas os quatro estados oficiais |
| Encerrada = resolvida | Distinguir RESOLVIDA de ENCERRADA |

## 7. Escopo resumido

**No sistema:** autenticação, permissões, cadastros, registro de ocorrências com um ou mais alunos, máquina de estados, histórico, ciência do responsável, avisos por e-mail quando configurados, relatórios e exportações, auditoria, recursos da LGPD e publicação na web, instalável como aplicativo pelo navegador.

**Fora do escopo:** notas e faltas (retiradas na versão 3.4), aplicativo móvel nativo, várias escolas na mesma instalação, integração automática com sistemas externos, conta para alunos ou responsáveis e IA no produto.
