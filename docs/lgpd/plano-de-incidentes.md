# Plano de resposta a incidentes (para imprimir)

Incidente: dado pessoal visto, copiado, alterado ou perdido por quem não deveria. Dados de menores contam como risco alto.

**Quem chamar:** direção: ______________ · encarregado: ______________ · quem administra o servidor: ______________

## 1. Conter (na hora)

1. No Polar: **Incidentes → Encerrar todas as sessões** (ADM).
2. Redefinir a senha das contas expostas e desativar as que não deveriam existir.
3. Trocar a senha do banco (Supabase), o `JWT_SECRET` (e o `CIENCIA_SECRET`, se houver) na Vercel e a senha do provedor de e-mail. Publicar de novo. Trocar essas chaves invalida os links de ciência enviados.

## 2. Registrar

Anotar o dia e a hora em que alguém soube e quem foi. Registrar em **Incidentes**: natureza dos dados, titulares, medidas de segurança em uso, riscos, motivo de eventual demora e o que será feito (LGPD, art. 48, § 1º).

## 3. Avisar

Direção e encarregado na mesma hora. A **Auditoria** ajuda a reconstruir o que houve: entradas, falhas de senha, consultas e exportações.

## 4. Comunicar

A controladora comunica a autoridade nacional (ANPD) e os titulares quando o incidente puder causar risco ou dano relevante, no prazo da norma em vigor. **Confira o prazo e o formulário no texto oficial** antes de agir. Anotar as datas no registro do incidente.

## 5. Corrigir e guardar

Corrigir a causa, documentar a correção e guardar o registro pelo prazo da norma.
