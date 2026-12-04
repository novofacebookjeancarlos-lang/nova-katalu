# E-mails de autenticação em homologação

| Template Supabase | Arquivo | Assunto |
|---|---|---|
| Confirm signup | `supabase/templates/confirmacao.html` | Confirme seu e-mail na Katálu |
| Reset password | `supabase/templates/recuperacao.html` | Redefina sua senha na Katálu |
| Invite user | `supabase/templates/convite.html` | Seu convite para a Katálu |
| Change email address | `supabase/templates/troca-email.html` | Confirme a troca de e-mail na Katálu |

1. Selecione o Supabase de homologação. Em Authentication → URL Configuration, defina a Site URL e permita os endereços HTTPS exatos de callback. Cadastro usa `/onboarding` e recuperação usa `/acesso?modo=redefinir`.
2. Em Authentication → Email Templates, copie o assunto e o HTML de cada arquivo para o template correspondente. A variável `{{ .ConfirmationURL }}` é preenchida pelo Supabase. Os arquivos versionam o conteúdo. A cópia no painel continua necessária.
3. Configure SMTP dedicado ao teste e confirme SPF, DKIM e DMARC com o provedor. Desative reescrita de links para evitar consumo antecipado por rastreamento.
4. Dispare cada e-mail para contas fictícias autorizadas em Gmail e Outlook. Registre assunto, pasta recebida, cabeçalhos de autenticação do domínio e URL final sem o token. Valide em celular e webmail. Verifique expiração e falha na segunda abertura. Para troca segura de e-mail, teste o fluxo nas duas caixas.
5. Para reverter, restaure assunto e HTML anteriores no projeto de homologação. Confirme que a recuperação e o cadastro continuam abrindo os callbacks corretos.

Os e-mails operacionais de assinatura, pedidos e suspensão dependem de regras e remetente validados em sandbox.

[Templates do Supabase Auth](https://supabase.com/docs/guides/auth/auth-email-templates) · [Configuração SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
