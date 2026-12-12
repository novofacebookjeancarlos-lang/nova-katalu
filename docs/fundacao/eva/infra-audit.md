# Infraestrutura e inventário sanitizado — 04/12/2026
Base Git b976c0f821c559b7ad1d2e4eb842b3004447890c, main retornou o mesmo SHA. Árvore 1119 blobs, truncada=false. Diretórios por contagem: {".agents":269,"(raiz)":10,".github":5,"design-system":8,"docs":62,"public":169,"scripts":2,"src":409,"supabase":106,"tests":79}.
Node/React/TanStack/Nitro/Vite/Workers, Supabase Postgres 17.12.0.002, R2 via S3 (aws4fetch). package-lock presente: 376 entradas. As versões são do manifesto, não avaliação CVE.
## Dependências e devDependencies
- @fontsource-variable/dm-sans ^5.3.0
- @fontsource-variable/instrument-sans ^5.3.0
- @fontsource-variable/playfair-display ^5.3.0
- @radix-ui/react-dialog ^1.3.1
- @radix-ui/react-dropdown-menu ^2.2.1
- @supabase/supabase-js ^2.110.2
- @tanstack/react-router 1.170.45
- @tanstack/react-start 1.168.60
- @tanstack/react-table ^8.21.3
- aws4fetch 1.0.20
- fflate 0.8.2
- lucide-react 1.84.0
- motion ^14.14.0
- react ^19.2.0
- react-dom ^19.2.0
- tailwindcss ^4.2.1
- zod ^4.6.7
- @electric-sql/pglite ^0.5.8
- @lovable.dev/vite-tanstack-config 2.13.1
- @types/node ^22.16.5
- @types/react ^19.2.0
- @types/react-dom ^19.2.0
- axe-core ^4.14.1
- nitro 3.0.260603-beta
- playwright ^1.65.1
- typescript ^5.8.3
- vite 8.0.16
- wrangler 4.50.0
## Variáveis documentadas no .env.example (somente nomes; não inventariadas no ambiente efetivo)
- ACCOUNTANT_JOB_TOKEN
- ACCOUNTANT_LINK_SECRET
- ASAAS_MODE
- ASAAS_PRODUCTION_KEY
- ASAAS_SANDBOX_KEY
- ASAAS_WEBHOOK_TOKEN
- BILLING_JOB_TOKEN
- BLING_CLIENT_ID
- BLING_CLIENT_SECRET
- BULK_AI_JOB_TOKEN
- CF_SAAS_API_TOKEN
- CF_SAAS_CNAME_TARGET
- CF_SAAS_ZONE_ID
- ENABLE_COMMERCE_OAUTH
- ENABLE_PERSONALIZED_PLAN_QUOTE
- ENABLE_UPGRADE_BILLING
- GOOGLE_FEED_JOB_TOKEN
- INTEGRATIONS_ENCRYPTION_KEY
- KATALU_ACCOUNTANT_EMAIL_ENABLED
- KATALU_BLING_ENABLED
- KATALU_BLING_SYNC_ENABLED
- KATALU_BULK_AI_ENABLED
- KATALU_CUSTOM_DOMAINS_ENABLED
- KATALU_ERP_EXPORT_ENABLED
- KATALU_GOOGLE_FEED_ENABLED
- KATALU_RESEND_API_KEY
- KATALU_TRANSACTIONAL_FROM
- KATALU_UPGRADE_EMAIL_ENABLED
- ME_CLIENT_ID
- ME_CLIENT_SECRET
- ME_FULFILLMENT_ENABLED
- ME_MODE
- ME_PRODUCTION_ENABLED
- ME_REDIRECT_URI
- ME_USER_AGENT
- MP_CLIENT_ID
- MP_CLIENT_SECRET
- MP_MODE
- MP_PRODUCTION_ENABLED
- MP_REDIRECT_URI
- MP_WEBHOOK_SECRET
- PLATFORM_BOOTSTRAP_EMAIL
- PUBLIC_APP_URL
- R2_ACCESS_KEY_ID
- R2_ACCOUNT_ID
- R2_BUCKET_NAME
- R2_PUBLIC_URL
- R2_SECRET_ACCESS_KEY
- STOREFRONT_CHECKOUT_ENABLED
- STOREFRONT_MONTHLY_CENTS
- STOREFRONT_RATE_SECRET
- SUPABASE_SERVICE_ROLE_KEY
- SUPABASE_URL
- UPGRADE_EMAIL_TEST_RECIPIENT
- VITE_KATALU_COMMERCIAL_TERMS
- VITE_KATALU_LEGAL_ADDRESS
- VITE_KATALU_LEGAL_DOCUMENT
- VITE_KATALU_LEGAL_NAME
- VITE_KATALU_PRIVACY_EMAIL
- VITE_KATALU_SUPPORT_EMAIL
- VITE_PERSONALIZED_PLAN_PREVIEW
- VITE_SUPABASE_PUBLISHABLE_KEY
- VITE_SUPABASE_URL
- VITE_TURNSTILE_SITE_KEY
## Release GitHub
Secrets referenciados: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, NOVA_KATALU_SUPABASE_PUBLISHABLE_KEY, NOVA_KATALU_SUPABASE_URL. Variáveis: KATALU_CANONICAL_HOSTS, NOVA_KATALU_BILLING_MODE, NOVA_KATALU_COMMERCIAL_TERMS, NOVA_KATALU_LEGAL_ADDRESS, NOVA_KATALU_LEGAL_DOCUMENT, NOVA_KATALU_LEGAL_NAME, NOVA_KATALU_PRIVACY_EMAIL, NOVA_KATALU_PUBLIC_URL, NOVA_KATALU_SUPPORT_EMAIL, NOVA_KATALU_TURNSTILE_SITE_KEY, NOVA_KATALU_WORKER_NAME. Não consultamos valores. Verificação de existência no Worker está no workflow; inventário efetivo de nomes, escopos e flags ainda pendente.
Cinco workflows no SHA: checkout-transparent-ui, checkout-unified-check, control-p0, quality, release-production. Actions fixadas por SHA e contents:read nos revisados. Quality é manual/call; produção por push main com gates, incluindo typecheck/build, scanner de segredos, marcadores de schema, health. Não há regressão integral obrigatória por push. Sem alteração de ruleset: protected=false, rulesets repo=[]; regras herdadas ainda não comprovadas.
Release GitHub Actions 47365180498 do SHA base: success; log mostra Worker nova-katalu publicado em 04/12 15:29:19 UTC, versão 60ca3895-8a4c-40d6-b6e8-4dde26161086. Aba aberta do Cloudflare mostrou snapshot anterior, versão d7eccda8, data 14:39 UTC (100% tráfego). Não usar snapshot antigo para afirmar versão atual. Health src/routes/api.health.ts:6-17 só retorna status, não SHA. Falta conferência do deployment ativo atual por API/dashboard atualizado; não alteramos Cloudflare.
## Achados estáticos
- ALTO — configuração de governança confirmada no repositório: main sem proteção indicada e release direto por push main (.github/workflows/release-production.yml). Rulesets herdados/permissões de ambiente não verificadas. Recomendar PR + status checks, revisão e aprovação de produção.
- ALTO — proteção contra senhas vazadas desativada no advisor Auth. Ativar após validar plano e impacto. Não significa credenciais já comprometidas.
- ALTO potencial — public.is_platform_admin(): AAL2 é alternativa à code_session válida; control_account_allowed checa lista local de sessões revogadas, não existência de auth.sessions para caminho AAL2. Necessário reproduzir revogação externa no Auth real, verificar JWT TTL e requisito de MFA/step-up por operação. Não declarar bypass comprovado. Código alternativo de Control é decisão existente, não assumir segundo fator equivalente a TOTP.
- MÉDIO potencial — src/routes/api.media.ts:11-27 GET anônimo valida formato da chave, não publicação/tenant; cache público immutable 1 ano. Avaliar se imagens de rascunho/suspensão são privadas e estratégia de revogação. POST linhas 31-76 valida token e owns_store, MIME/magic bytes, limite 5MB inclusive stream e reserva quota; revisar limites por funcionário e corrida. R2 src/lib/r2.server.ts:11-18 usa credencial no servidor; ACL, bucket, escopo da chave e retenção não observados.
- MÉDIO potencial — src/features/control/accounts.server.ts:15-18 valida usuário e role antes de adminDb, mas request.json sem limite explícito local; comparar limites do Worker e bounded-json. Respostas privadas no-store e auditoria por operação; sem prova de exposição financeira.
- BAIXO/informacional — src/lib/catalog-import/archive.ts:11-53 contém rejeição de traversal/absoluto, 25MB comprimido, 60MB expandido, 800 entradas, duplicadas e assinatura. Não confirmar ZIP Slip; testar variações e consumo de CPU. Não escreve caminhos no disco.
- Demais classes (IDOR/BOLA, SSRF/OAuth, XSS, CSRF, injeção, tokens/logs, dependências): triagem e matriz preparadas; não declarar ausência de vulnerabilidades até testes/scan completos. PublicDb e service role precisam seguir server-only; scanner existente, nova suíte e CI.
## Advisors
Security: 14 no-policy — as 14 sem grant DML direto anon/auth (ver ACL), não corrigir com allow-all; 6 SECURITY DEFINER anon (subconjunto de 55 auth); fingerprint e triagem de guards em db-acl-inventory.md; 4 sem referência textual de guarda são 2 markers, public_catalog e shop_available (intenção pública; validar campos e status). catalog_order_message/receipt exigem store_id, id e request_key; avaliar segredo de capacidade/PII e rate limit; restantes têm referência textual a identidade/tenant/admin, não prova de segurança. 100 public SECURITY DEFINER, todos com search_path configurado; 66 policies control_account_guard RESTRICTIVE. Sem teste negativo real de cada RPC.
Performance: 29 FKs sem índice, 25 índices sem uso observado, 1 tabela sem PK storefront_rate_events. Triagem: checar EXPLAIN, janela e volume antes de propor índice; append-only/rate limiter pode não precisar PK; não excluir índice sem observar workload e constraints. Health: zero avisos no momento. Links oficiais: https://supabase.com/docs/guides/database/database-linter e https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection
## Banco
public 70 tabelas (todas RLS), 0 views, 100 policies, 24 triggers, 415 constraints, 189 índices, 164 funções/100 definers. control_private 11 tabelas, 8 RLS, 29 constraints, 13 índices, 3 funções/2 definers. legal_private 1 tabela RLS, 3 constraints, 1 índice, 1 função definer. personalized_private 1 tabela RLS, 2 constraints, 1 índice, 18 funções/16 definers. Três schemas privados sem USAGE anon/auth, sem acesso direto nas tabelas sem policies. Views gerenciadas em extensions/vault não foram auditadas em profundidade. auth 27 tabelas e storage 10; schemas gerenciados não alterados. Public sem tabela sem RLS. Definers nos quatro schemas têm search_path configurado. Inventário detalhado reproduzível em scripts/fundacao/inventory.sql.
## Lacunas
Não foi possível clonar por DNS no ambiente local; Node 22.16 disponível; sem Docker, psql, Semgrep local. Quatro testes puros executados 4/4 com blobs verificados; PGlite, npm audit, typecheck, build e Semgrep em workflow EVA isolado 47375342001, sem resultado conclusivo no momento desta coleta. Não executar backup real/restore sem destino seguro. Não aplicar SQL em produção. Skills consultadas: AGENTS, plano/especificação (seções pertinentes), cloudflare-security-audit, supabase, supabase-postgres-best-practices, workers-best-practices; leitura integral das demais skills e revisão de todo código pendentes. Documentação oficial de Supabase, GitHub e Cloudflare consultada. 
