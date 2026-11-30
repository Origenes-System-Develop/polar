# Teste de usabilidade e piloto

> **Modelo ainda não aplicado.** Nenhum teste com pessoas foi feito. Preencha uma cópia por participante.

## 1. Antes de começar

- **Quem:** 3 a 5 pessoas por perfil (professor, coordenação, direção, administração), da escola, que não participaram do desenvolvimento.
- **Onde:** no ambiente de teste ([como criar](../deploy/ambiente-de-teste.md)), nunca com dados reais de estudantes.
- **Quem conduz:** uma pessoa observa e anota; não ajuda, a menos que a participante desista da tarefa.

## 2. Termo de participação

> Estou sendo convidado(a) a testar o Polar, um sistema de registro de ocorrências escolares feito como trabalho de conclusão de curso. O que se avalia é o sistema, não a minha capacidade. A participação é voluntária, posso parar quando quiser, sem explicar o motivo, e não há pagamento. Serão anotados o meu perfil na escola, o tempo e o resultado das tarefas e as minhas respostas. O meu nome não aparece nos resultados publicados. Não vou usar dados reais de estudantes.
>
> Nome: ______________________  Assinatura: ______________________  Data: ____/____/______

Participantes são adultos que trabalham na escola. Guarde os termos separados das folhas de tarefas, que levam só o código do participante.

## 3. Folha de tarefas

Participante (código): ______  Perfil: ______  Aparelho: computador / celular  Data: ____/____/______  Versão: ______

Marque **S** (concluiu sem ajuda), **A** (concluiu com ajuda) ou **N** (não concluiu). O tempo começa quando a tarefa é lida e termina quando a pessoa diz que acabou.

| # | Perfil | Tarefa (ler em voz alta) | S/A/N | Tempo | Erros | O que travou |
| --- | --- | --- | --- | --- | --- | --- |
| P1 | Professor | Entre no sistema. | | | | |
| P2 | Professor | Registre que um aluno usou o celular durante a aula hoje. | | | | |
| P3 | Professor | Registre uma discussão entre dois alunos, dizendo o papel de cada um. | | | | |
| P4 | Professor | Mostre onde está o que você acabou de registrar. | | | | |
| C1 | Coordenação | Encontre a ocorrência da discussão e comece a analisá-la. | | | | |
| C2 | Coordenação | Anote o que foi combinado e marque a ocorrência como resolvida. | | | | |
| C3 | Coordenação | O local está errado no relato de uma ocorrência em análise. Corrija sem apagar o original. | | | | |
| C4 | Coordenação | Gere o relatório do bimestre e baixe a planilha. | | | | |
| D1 | Direção | Devolva uma ocorrência resolvida, explicando o motivo. | | | | |
| D2 | Direção | Encerre outra ocorrência resolvida. | | | | |
| D3 | Direção | Um professor esqueceu a senha. Gere uma nova para ele. | | | | |
| D4 | Direção | Um responsável pediu para ver os dados do filho. Registre o pedido e baixe os dados. | | | | |
| A1 | Administração | Cadastre um aluno com o e-mail do responsável. | | | | |
| A2 | Administração | Desative a conta de uma pessoa que saiu da escola. | | | | |
| A3 | Administração | Descubra quem entrou no sistema hoje. | | | | |

**Preparação das tarefas:** antes de cada sessão, deixe uma ocorrência em análise (C3) e duas resolvidas (D1 e D2).

## 4. Escala SUS

Aplicar logo depois das tarefas, antes de conversar. Para cada frase, de **1** (discordo totalmente) a **5** (concordo totalmente).

| # | Frase | 1 a 5 |
| --- | --- | --- |
| 1 | Eu usaria este sistema com frequência. | |
| 2 | Achei o sistema mais complicado do que precisava ser. | |
| 3 | Achei o sistema fácil de usar. | |
| 4 | Eu precisaria da ajuda de alguém com conhecimento técnico para usar este sistema. | |
| 5 | As funções do sistema estão bem ligadas umas às outras. | |
| 6 | Achei o sistema muito inconsistente. | |
| 7 | Acho que a maioria das pessoas aprenderia a usar este sistema rapidamente. | |
| 8 | Achei o sistema muito trabalhoso de usar. | |
| 9 | Senti confiança ao usar o sistema. | |
| 10 | Precisei aprender muitas coisas antes de conseguir usar o sistema. | |

**Cálculo:** nas frases ímpares, nota − 1; nas pares, 5 − nota. Some os dez valores e multiplique por 2,5. O resultado vai de 0 a 100 e **não é uma porcentagem**. Frase sem resposta recebe 3.

## 5. Entrevista de fechamento (15 minutos)

1. O que ficou mais fácil do que o jeito de hoje?
2. O que ficou mais difícil?
3. O que faltou?

## 6. Resultados

| Perfil | Participantes | Tarefas concluídas sem ajuda | Tempo médio para registrar | SUS médio (mínimo e máximo) |
| --- | --- | --- | --- | --- |
| Professor | | | | |
| Coordenação | | | | |
| Direção | | | | |
| Administração | | | | |

| Problema observado | Quantas pessoas | Gravidade (impede, atrasa, incomoda) | O que fazer |
| --- | --- | --- | --- |
| | | | |

## 7. Uso piloto (depois do teste)

Só com dados reais depois de: autorização da direção e da Secretaria da Educação, [relatório de impacto](../lgpd/minuta-relatorio-de-impacto.md) aprovado ou decisão registrada, encarregado indicado, base legal definida e responsáveis informados. Duração sugerida: um bimestre, em uma turma ou um segmento.

### Indicadores que o banco calcula

Executar no editor SQL, no começo e no fim do piloto.

```sql
-- Tempo médio entre o registro e o encerramento
SELECT avg(h.criado_em - o.criado_em) AS tempo_medio, count(*) AS encerradas
FROM ocorrencias o
JOIN ocorrencia_historico h ON h.ocorrencia_id = o.id AND h.status = 'ENCERRADA'
WHERE o.status = 'ENCERRADA';

-- Ciência confirmada, contada por responsável avisável (um por aluno de cada ocorrência)
SELECT count(*) AS total, count(ciencia_em) AS com_ciencia,
       round(100.0 * count(ciencia_em) / nullif(count(*), 0), 1) AS percentual
FROM ocorrencia_alunos;

-- Ocorrências em que todos os responsáveis confirmaram
SELECT count(*) AS ocorrencias, count(*) FILTER (WHERE todas) AS com_todas_as_ciencias
FROM (SELECT ocorrencia_id, bool_and(ciencia_em IS NOT NULL) AS todas
      FROM ocorrencia_alunos GROUP BY ocorrencia_id) x;
```

As consultas foram executadas em 29/11/2026 no PostgreSQL local, sobre os dados fictícios do roteiro automático, e responderam sem erro. Os valores obtidos ali não medem nada.

### Indicadores que o banco não dá

| Indicador | Como medir |
| --- | --- |
| Tempo para registrar | Cronometrar da abertura do formulário até a confirmação |
| Informação perdida | Fatos que a coordenação soube por outro meio e que não estavam no sistema, no mesmo período |
| Papel economizado | Folhas do livro de ocorrências antes e depois |
