# Vitrina

Implementação inicial de um SaaS de catálogo e loja virtual mensal. O nome é provisório e está em `src/lib/brand.ts`.

## Desenvolvimento local

1. Use Node 24 e execute `npm ci`.
2. Execute `npm test`, `npm run build` e `npm run check`.
3. Execute `npm run dev` e abra a URL local. A landing e `/loja/demonstracao` usam dados fictícios incorporados.

Para o painel autenticado, crie um projeto Supabase dedicado, aplique as migrações em ordem e configure `.env.local` com as variáveis de `.env.example`. O acesso de admin depende de um usuário autorizado em `platform_admins`. O build prepara um Worker Cloudflare com Nitro, mas publicar requer conta e domínio da Vitrina.

O checkout vincula o pagador à loja e cria a assinatura no Asaas. Cobranças usam `ASAAS_MODE=sandbox` por padrão e a chave `ASAAS_SANDBOX_KEY`. Para cobranças reais, só após homologação, configurar `ASAAS_MODE=production`, `ASAAS_PRODUCTION_ENABLED=true` e `ASAAS_PRODUCTION_KEY` no Worker, além de conciliar `platform_billing_environment` no banco. A chave de produção sozinha não ativa cobranças. A criação da assinatura não libera acesso. O webhook chama `POST /api/billing/webhook` e envia o segredo `ASAAS_WEBHOOK_TOKEN` no cabeçalho `asaas-access-token`. A conciliação interna usa `POST /api/billing/reconcile` com o segredo `BILLING_JOB_TOKEN`.

## Estado desta revisão

- Landing, vitrine com quatro estilos, busca, produto, carrinho, solicitação de pedido WhatsApp e criação de pedido online pendente.
- Banco com RLS de lojistas, produtos, categorias, variantes, pedidos, publicação e estados de cobrança. Onboarding salva progresso e compartilha o componente de vitrine com a página pública.
- Painel com edição de produtos, variantes, estoque, categorias, URLs de imagens, tema e leitura de pedidos. Administração com leitura de lojas e cobranças.
- Checkout de desenvolvimento, adaptador Asaas Sandbox, webhook, registro de cobranças e eventos e endpoint de conciliação.
- Pendentes para homologação: publicação privada, Supabase e Storage dedicados, upload de arquivos, propriedade e roteamento de domínio, recebimento e confirmação do pagamento dos pedidos, cancelamento e reativação de assinatura via Asaas, execução real do agendador e testes sandbox ponta a ponta.
- As capacidades de teste de estoque e isolamento usam PostgreSQL local PGlite. A vitrine usa Cache-Control no-store; exige teste do Worker publicado antes de mudar política de cache.
- Um POST de assinatura com resposta incerta não é repetido automaticamente sem localizar a referência no provedor. Se a consulta continuar vazia, a operação precisa de conciliação assistida.

Veja [matriz do MVP](docs/matriz-mvp.md) e [versões das skills](docs/skills.md).

Guia do beta, MFA, ambientes financeiros e critérios para liberar produção: [Operação beta e lançamento](docs/operacao-beta-e-lancamento.md).
