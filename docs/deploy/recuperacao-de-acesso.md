# Recuperação de acesso

Para quando ninguém consegue entrar com uma conta de administração. Nenhum destes caminhos apaga dados. **Nunca use o `reset:usuarios` para isso:** ele apaga ocorrências, histórico, notas, faltas e auditoria.

## Antes: o que a tela resolve

| Quem esqueceu a senha | Como resolver |
| --- | --- |
| Qualquer pessoa, com e-mail configurado | **Esqueci minha senha** na tela de entrada (link por e-mail, válido por 30 minutos) |
| Professor, coordenação ou direção | A direção ou a administração usa **Redefinir senha** em Usuários |
| Administração, havendo outra conta de administração ativa | A outra conta usa **Redefinir senha** |
| Única conta de administração (esquecida, bloqueada ou desativada) | Um dos caminhos abaixo |

Mantenha **duas** contas de administração: a tela de Usuários avisa quando só há uma.

## Caminho A: novo administrador pelas variáveis da Vercel

Precisa do painel da Vercel; não precisa de acesso ao banco.

1. Em **Environment Variables**, defina `BOOTSTRAP_ADMIN_EMAIL` com um e-mail que **ainda não existe** no sistema e `BOOTSTRAP_ADMIN_PASSWORD` com uma senha forte.
2. Publique de novo (**Redeploy**) para a API reiniciar.
3. Entre com a conta nova. O sistema exige a troca da senha.
4. Em **Usuários**, use **Redefinir senha** na conta antiga (ou desative-a).
5. **Apague as duas variáveis** e publique de novo.

O sistema não sobrescreve conta existente: por isso o e-mail precisa ser novo.

## Caminho B: script no computador de quem tem a conexão do banco

Com `DATABASE_URL` (e `DATABASE_SSL=true` no Supabase) em `apps/api/.env`, na raiz do repositório:

```bash
pnpm redefinir:senha --email adm@escola.exemplo
```

O script reativa e destrava a conta, encerra as sessões abertas, registra `SENHA_REDEFINIDA_MANUAL` na auditoria e mostra a senha provisória uma única vez. E-mail inexistente é recusado.

## Caminho C: direto no SQL Editor do Supabase

Quando não há como rodar o script. Gere o *hash* da senha provisória, na pasta `apps/api`:

```powershell
$env:NOVA = Read-Host "Senha provisoria"
node -e "console.log(require('bcryptjs').hashSync(process.env.NOVA, 10))"
```

No SQL Editor, troque `<HASH>` e `<EMAIL>`:

```sql
begin;

update users
   set senha_hash = '<HASH>', ativo = true, precisa_trocar_senha = true,
       tentativas_login_invalidas = 0, bloqueado_ate = null,
       versao_token = versao_token + 1, atualizado_em = now()
 where email = '<EMAIL>' and papel = 'ADM';

insert into audit_logs (id, usuario_id, acao, entidade, entidade_id, metadata, criado_em)
select gen_random_uuid()::text, null, 'SENHA_REDEFINIDA_MANUAL', 'usuarios', id,
       '{"ator":"sistema","origem":"sql"}'::jsonb, now()
  from users where email = '<EMAIL>' and papel = 'ADM';

commit;
```

Confira o e-mail antes de executar: senha trocada na conta errada é acesso concedido à pessoa errada. Entregue a senha provisória pessoalmente, sem colar em conversa ou documento.
