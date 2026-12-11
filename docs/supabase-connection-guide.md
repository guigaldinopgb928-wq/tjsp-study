# Conectar o Supabase correto ao TJ-SP Study

## 1. Abrir ou criar o projeto correto

Entre no [Supabase Dashboard](https://supabase.com/dashboard) com a mesma conta que deve ser usada pelo projeto. Abra o projeto existente do TJ-SP Study ou crie um novo projeto. Confirme que ele aparece na organização correta e anote apenas mentalmente o nome/ref do projeto; não envie tokens pelo chat.

## 2. Obter os valores do projeto

No Dashboard, abra **Integrations > Data API** para confirmar a URL da API. A documentação oficial também indica **Settings > API Keys** para as chaves. Para o navegador, use a publishable key ou a chave legada `anon`. Para o servidor, use a secret key ou a chave legada `service_role`. A chave de servidor nunca pode ir para o navegador, código versionado ou mensagens. Referências: [Data API](https://supabase.com/docs/guides/api) e [API keys](https://supabase.com/docs/guides/getting-started/api-keys).

No ambiente seguro do projeto Manus, substitua estes valores, sem colá-los no chat:

```text
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable-ou-anon>
SUPABASE_SERVICE_ROLE_KEY=<secret-ou-service-role>
TJSP_ALLOWED_USER_EMAIL=seu-email@example.com
```

Se o UUID autorizado ainda corresponder a outro usuário, remova-o ou substitua-o pelo UUID do novo usuário. A aplicação aceita o e-mail autorizado ou o UUID autorizado.

## 3. Aplicar as migrations

A forma versionada é ligar a CLI ao projeto e executar `supabase db push`; a documentação recomenda preservar migrations no repositório e evitar alterações manuais que desalinhem o histórico. Como alternativa temporária, abra **SQL Editor** e execute os arquivos do projeto nesta ordem, sem editar o conteúdo:

1. `supabase/migrations/0001_private_core.sql`
2. `supabase/migrations/0002_attempt_items_and_deadline.sql`

Se o SQL Editor retornar erro, pare e guarde a mensagem exata. Não execute comandos destrutivos nem apague tabelas existentes.

## 4. Criar o usuário privado

No Dashboard, vá a **Authentication > Users > Add user**. Crie o usuário com `seu-email@example.com`, confirme o e-mail conforme o fluxo do Dashboard e defina uma senha forte diretamente no painel. Não envie a senha por chat. A documentação do Supabase confirma que usuários Auth podem ser criados pelo Dashboard e que e-mail não confirmado pode impedir o login: [Users](https://supabase.com/docs/guides/auth/users).

## 5. Validar

Depois de conectar o projeto e aplicar as migrations, informe apenas que terminou. Então o TJ-SP Study poderá verificar, sem revelar segredos:

- projeto Supabase visível;
- `/api/diagnostics` autenticado;
- tabelas e contagens reais;
- criação de perfil;
- login do usuário autorizado;
- persistência das tentativas e respostas.

Nenhuma chave, senha ou token deve ser enviado nesta conversa.
