# Vitrina

Implementação inicial de um SaaS de catálogo e loja virtual mensal. O nome é provisório e está em `src/lib/brand.ts`.

## Desenvolvimento local

1. Use Node 24 e execute `npm ci`.
2. Execute `npm test`, `npm run build` e `npm run check`.
3. Execute `npm run dev` e abra a URL local. A landing e `/loja/demonstracao` usam dados fictícios incorporados.

Para o painel autenticado, crie um projeto Supabase dedicado, aplique as migrações em ordem e configure `.env.local` com as variáveis de `.env.example`. O acesso de admin depende de um usuário autorizado em `platform_admins`. O build prepara um Worker Cloudflare com Nitro, mas publicar requer conta e domínio da Vitrina.

Para iniciar uma cobrança, crie um cliente fictício no Asaas Sandbox com `externalReference` igual ao UUID da loja. Informe o ID do cliente em `/checkout`. O valor mensal padrão de teste é R$ 29,90. A criação da assinatura não libera acesso. O webhook deve chamar `POST /api/billing/webhook` com o token configurado. A conciliação interna usa `POST /api/billing/reconcile` com o token de job.

## Estado desta revisão

- Landing, vitrine com quatro estilos, busca, produto, carrinho, solicitação de pedido WhatsApp e criação de pedido online pendente.
- Banco com RLS de lojistas, produtos, categorias, variantes, pedidos, publicação e estados de cobrança. Onboarding salva progresso e compartilha o componente de vitrine com a página pública.
- Painel com edição de produtos, variantes, estoque, categorias, URLs de imagens, tema e leitura de pedidos. Administração com leitura de lojas e cobranças.
- Checkout de desenvolvimento, adaptador Asaas Sandbox, webhook, registro de cobranças e eventos e endpoint de conciliação.
- Pendentes para homologação: publicação privada, Supabase e Storage dedicados, upload de arquivos, propriedade e roteamento de domínio, recebimento e confirmação do pagamento dos pedidos, cancelamento e reativação de assinatura via Asaas, execução real do agendador e testes sandbox ponta a ponta.
- As capacidades de teste de estoque e isolamento usam PostgreSQL local PGlite. A vitrine usa Cache-Control no-store; exige teste do Worker publicado antes de mudar política de cache.
- Um POST de assinatura com resposta incerta não é repetido automaticamente sem localizar a referência no provedor. Se a consulta continuar vazia, a operação precisa de conciliação assistida.

Veja [matriz do MVP](docs/matriz-mvp.md) e [versões das skills](docs/skills.md).
