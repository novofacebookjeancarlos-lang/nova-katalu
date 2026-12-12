# Inventário da reconstrução

Base recuperável: bda0b41.

src/components/atelier/atelier.css
src/components/atelier/bag.tsx
src/components/atelier/storefront.tsx
src/components/brand-link.tsx
src/components/media-field.tsx
src/components/merchant.tsx
src/components/merchant/admin/create-store-dialog.tsx
src/components/merchant/admin/shell.css
src/components/merchant/appearance.css
src/components/merchant/appearance.tsx
src/components/merchant/catalog-import.tsx
src/components/merchant/categories.tsx
src/components/merchant/inventory.tsx
src/components/merchant/navigation.tsx
src/components/merchant/overview.css
src/components/merchant/overview.tsx
src/components/merchant/product-form.tsx
src/components/merchant/products.tsx
src/components/merchant/shop-editor.tsx
src/components/merchant/types.ts
src/components/merchant/workspace.css
src/components/remote-settings-shell.tsx
src/components/storefront.css
src/components/storefront.tsx
src/components/variant-editor.tsx
src/features/auth/access.tsx
src/features/auth/email-confirmation.tsx
src/features/auth/index.ts
src/features/auth/modes.ts
src/features/billing-reports/index.ts
src/features/billing-reports/sales-report.tsx
src/features/customers/customers.tsx
src/features/customers/export-customers.ts
src/features/customers/index.ts
src/features/orders/index.ts
src/features/orders/merchant-orders.tsx
src/features/orders/order-contact.tsx
src/lib/asaas.server.ts
src/lib/atelier-demo.ts
src/lib/brand.ts
src/lib/catalog-import/archive.ts
src/lib/catalog-import/manifest.ts
src/lib/catalog.ts
src/lib/image-types.ts
src/lib/media.ts
src/lib/r2.server.ts
src/lib/session.ts
src/lib/supabase.ts
src/lib/variant-colors.ts
src/routeTree.gen.ts
src/router.tsx
src/routes/__root.tsx
src/routes/acesso.tsx
src/routes/api.billing.reconcile.ts
src/routes/api.billing.start.ts
src/routes/api.billing.webhook.ts
src/routes/api.media.ts
src/routes/checkout.tsx
src/routes/conta.tsx
src/routes/control.tsx
src/routes/index.tsx
src/routes/l.$slug.tsx
src/routes/loja.$slug.produto.$product.tsx
src/routes/loja.$slug.tsx
src/routes/painel.tsx
src/routes/privacidade.tsx
src/routes/termos.tsx
src/styles.css
src/styles/remote-auth.css
src/styles/remote-control.css
src/styles/remote-landing.css
src/styles/remote-merchant-components.css
src/styles/remote-settings.css
src/styles/remote-workspace.css

## Andamento
Clientes e Categorias têm listagens, busca e formulários sob demanda. A base compartilhada inclui diálogo nativo, tabelas e tokens da área de gestão. Os contratos de Supabase permanecem os mesmos.

Critérios ainda abertos: comparação individual das 25 referências, catálogo de componentes, demais telas, Control, vitrines, autenticação, auditoria completa de paridade, capturas nas quatro larguras e publicação em homologação. O próximo passo é isolar os serviços de gestão e completar os componentes fundamentais antes de substituir o shell.

## Continuidade

Pedidos passou de itens expansíveis a tabela com busca, canal, detalhes em diálogo e confirmação contextual. Faturamento passou a indicadores e tabela por canal, com ausência de dados sinalizada.

Na retomada, integrar e testar as frentes de Control, catálogo, autenticação e produtos/estoque/importação; completar tokens, componentes, página interna de homologação e app shell; concluir as demais telas, onboarding, integrações e exclusão dos componentes substituídos. Capturar antes/depois em 390, 768, 1440 e 1920 px e executar os quatro comandos de validação. Landing e publicação entram após aceite. Nenhuma tela possui aceite visual final nesta revisão.
