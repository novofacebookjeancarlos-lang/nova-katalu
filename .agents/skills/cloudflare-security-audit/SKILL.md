---
name: cloudflare-security-audit
description: Revisão defensiva de código e configuração de segurança da Katálu, incluindo Cloudflare Workers, R2, Supabase e pagamentos. Use para alterações sensíveis e auditorias de segurança.
---

# Auditoria defensiva da Katálu

Adaptação local da metodologia [Cloudflare Security Audit](https://github.com/cloudflare/security-audit-skill/tree/c1c8a8c1471069fb0e188eeaff69b8e8db6564a8), revisão fixada. Leia primeiro o AGENTS.md e as seções 15 e 16 da especificação Katálu 2.0.

1. Defina o escopo e identifique quem pode acessar cada recurso, quais controles aplicam a autorização e onde dados atravessam fronteiras de confiança.
2. Revise o código e a configuração. Priorize sessão, papel e isolamento por loja, RLS, segredos no servidor, integridade de preço e estoque, assinatura e idempotência de webhooks, escopo de credenciais R2 e cache de páginas privadas.
3. Verifique as correções com testes defensivos de invariantes e dados fictícios em ambiente isolado. Use inspeção estática quando a verificação exigir credenciais, sistemas reais ou execução de código não confiável.
4. Para cada achado, registre o ID da especificação, arquivo, linha, severidade, efeito concreto, evidência e menor correção efetiva. Identifique observações ainda sem evidência suficiente.
5. Registre o que foi validado na auditoria do projeto. Mantenha valores de credenciais e dados pessoais fora dos relatórios.

O escopo é revisão defensiva, mitigação e testes dos controles do projeto. Consulte a documentação oficial do Cloudflare antes de alterar Wrangler, WAF, Turnstile, cache ou configurações de R2.
