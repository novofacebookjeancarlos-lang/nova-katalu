# Matriz de cobertura — refinamento global de UI/UX

Base: `f6dd20681612d7623c4c944962f535e45902a1fd`. Inventário estático de TSX/CSS e rotas (inclui handlers de API para controle de escopo). Não equivale à revisão integral de jornadas.

C = código alterado, homologação pendente; I = inspecionado estaticamente, sem alteração; P = inventariado, revisão pendente.

| Arquivo | Estado | Problema/técnica | Evidência / teste |
|---|---|---|---|
| `src/components/brand-link.tsx` | P | A classificar | Pendente |
| `src/components/legal-shell.css` | C | Ergonomia, navegação ou confirmação/tempo de movimento | Diff; homologação pendente |
| `src/components/legal-shell.tsx` | C | Ergonomia, navegação ou confirmação/tempo de movimento | Diff; homologação pendente |
| `src/components/media-field.css` | P | A classificar | Pendente |
| `src/components/media-field.tsx` | P | A classificar | Pendente |
| `src/components/merchant.tsx` | P | A classificar | Pendente |
| `src/components/merchant/appearance.css` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/components/merchant/appearance.tsx` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/components/merchant/banner-manager.css` | P | A classificar | Pendente |
| `src/components/merchant/banner-manager.tsx` | P | A classificar | Pendente |
| `src/components/merchant/bulk-product-editor.tsx` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/components/merchant/bulk-selection.css` | C | Consolidado no workspace-list oficial, sem folha concorrente | Removido; homologação pendente |
| `src/components/merchant/catalog-import.tsx` | P | A classificar | Pendente |
| `src/components/merchant/catalog-operations.css` | P | A classificar | Pendente |
| `src/components/merchant/categories.tsx` | P | A classificar | Pendente |
| `src/components/merchant/classico-sections-editor.tsx` | P | A classificar | Pendente |
| `src/components/merchant/footer-settings.tsx` | P | A classificar | Pendente |
| `src/components/merchant/inventory-movement.css` | P | A classificar | Pendente |
| `src/components/merchant/inventory-movement.tsx` | P | A classificar | Pendente |
| `src/components/merchant/inventory.tsx` | P | A classificar | Pendente |
| `src/components/merchant/layout-options.tsx` | P | A classificar | Pendente |
| `src/components/merchant/navigation-shell.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/components/merchant/navigation.tsx` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/components/merchant/overview.css` | P | A classificar | Pendente |
| `src/components/merchant/overview.tsx` | P | A classificar | Pendente |
| `src/components/merchant/palette-editor.css` | P | A classificar | Pendente |
| `src/components/merchant/palette-editor.tsx` | P | A classificar | Pendente |
| `src/components/merchant/product-form.tsx` | P | A classificar | Pendente |
| `src/components/merchant/product-shipping-fields.tsx` | P | A classificar | Pendente |
| `src/components/merchant/products.css` | P | A classificar | Pendente |
| `src/components/merchant/products.tsx` | P | A classificar | Pendente |
| `src/components/merchant/publish-action.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/components/merchant/sales-spotlight.css` | P | A classificar | Pendente |
| `src/components/merchant/sales-spotlight.tsx` | P | A classificar | Pendente |
| `src/components/merchant/settings.css` | P | A classificar | Pendente |
| `src/components/merchant/settings.tsx` | P | A classificar | Pendente |
| `src/components/merchant/shop-editor.tsx` | P | A classificar | Pendente |
| `src/components/merchant/store-preview.css` | P | A classificar | Pendente |
| `src/components/merchant/store-preview.tsx` | P | A classificar | Pendente |
| `src/components/merchant/storefront-preview.tsx` | P | A classificar | Pendente |
| `src/components/merchant/storefront-settings.tsx` | P | A classificar | Pendente |
| `src/components/merchant/storefront-type-picker.tsx` | P | A classificar | Pendente |
| `src/components/merchant/theme-picker.css` | P | A classificar | Pendente |
| `src/components/merchant/theme-picker.tsx` | P | A classificar | Pendente |
| `src/components/merchant/vitrine2-banner-manager.tsx` | P | A classificar | Pendente |
| `src/components/merchant/vitrine2-sections-editor.css` | P | A classificar | Pendente |
| `src/components/merchant/vitrine2-sections-editor.tsx` | P | A classificar | Pendente |
| `src/components/merchant/workspace.css` | P | A classificar | Pendente |
| `src/components/remote-settings-shell.tsx` | P | A classificar | Pendente |
| `src/components/variant-editor.tsx` | P | A classificar | Pendente |
| `src/components/variant-picker.css` | P | A classificar | Pendente |
| `src/features/auth/access.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/auth/access.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/auth/email-confirmation.tsx` | I | Revisão estática inicial | Pendente |
| `src/features/auth/email-link.tsx` | P | A classificar | Pendente |
| `src/features/auth/turnstile.tsx` | P | A classificar | Pendente |
| `src/features/billing-reports/catalog-finance.tsx` | P | A classificar | Pendente |
| `src/features/billing-reports/finance-metrics.tsx` | P | A classificar | Pendente |
| `src/features/billing-reports/sales-report.css` | P | A classificar | Pendente |
| `src/features/billing-reports/sales-report.tsx` | P | A classificar | Pendente |
| `src/features/bulk-ai/bulk-workspace.css` | P | A classificar | Pendente |
| `src/features/bulk-ai/bulk-workspace.tsx` | P | A classificar | Pendente |
| `src/features/commerce/merchant-integrations.css` | P | A classificar | Pendente |
| `src/features/commerce/merchant-integrations.tsx` | P | A classificar | Pendente |
| `src/features/commercial-ui/commercial-ui.css` | P | A classificar | Pendente |
| `src/features/commercial-ui/initial-checkout.css` | P | A classificar | Pendente |
| `src/features/commercial-ui/initial-checkout.tsx` | P | A classificar | Pendente |
| `src/features/commercial-ui/merchant-finance.tsx` | P | A classificar | Pendente |
| `src/features/commercial-ui/operation-payment.tsx` | P | A classificar | Pendente |
| `src/features/commercial-ui/pix-checkout.css` | P | A classificar | Pendente |
| `src/features/commercial-ui/pix-checkout.tsx` | P | A classificar | Pendente |
| `src/features/commercial-ui/plan-cards.tsx` | P | A classificar | Pendente |
| `src/features/commercial-ui/plan-overview.tsx` | P | A classificar | Pendente |
| `src/features/control/access-shell.tsx` | P | A classificar | Pendente |
| `src/features/control/account-audit.tsx` | P | A classificar | Pendente |
| `src/features/control/accounts.css` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/features/control/accounts.tsx` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/features/control/advanced-account-actions.tsx` | P | A classificar | Pendente |
| `src/features/control/commercial-control.tsx` | P | A classificar | Pendente |
| `src/features/control/control-access.css` | P | A classificar | Pendente |
| `src/features/control/control.css` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/features/control/design-system.css` | P | A classificar | Pendente |
| `src/features/control/design-system.tsx` | P | A classificar | Pendente |
| `src/features/control/index.tsx` | P | A classificar | Pendente |
| `src/features/control/insights.tsx` | P | A classificar | Pendente |
| `src/features/control/login.tsx` | P | A classificar | Pendente |
| `src/features/control/mfa.tsx` | P | A classificar | Pendente |
| `src/features/control/operations-console.tsx` | P | A classificar | Pendente |
| `src/features/control/payment-details.tsx` | P | A classificar | Pendente |
| `src/features/control/platform-monitor.tsx` | P | A classificar | Pendente |
| `src/features/control/reconciliation-queue.tsx` | P | A classificar | Pendente |
| `src/features/control/refund-controls.tsx` | P | A classificar | Pendente |
| `src/features/control/reports.css` | P | A classificar | Pendente |
| `src/features/control/storage-inventory.tsx` | P | A classificar | Pendente |
| `src/features/control/store-contract.tsx` | P | A classificar | Pendente |
| `src/features/control/store-detail.tsx` | P | A classificar | Pendente |
| `src/features/control/stores.tsx` | P | A classificar | Pendente |
| `src/features/control/support-console.tsx` | P | A classificar | Pendente |
| `src/features/control/views.tsx` | P | A classificar | Pendente |
| `src/features/custom-domain/domain-settings.tsx` | P | A classificar | Pendente |
| `src/features/customers/customers.css` | P | A classificar | Pendente |
| `src/features/customers/customers.tsx` | P | A classificar | Pendente |
| `src/features/erp-export/accountant-settings.tsx` | P | A classificar | Pendente |
| `src/features/erp-export/bling-workspace.tsx` | P | A classificar | Pendente |
| `src/features/erp-export/erp-workspace.css` | P | A classificar | Pendente |
| `src/features/erp-export/export-workspace.tsx` | P | A classificar | Pendente |
| `src/features/google-feed/feed-workspace.css` | P | A classificar | Pendente |
| `src/features/google-feed/feed-workspace.tsx` | P | A classificar | Pendente |
| `src/features/landing/landing.css` | P | A classificar | Pendente |
| `src/features/landing/landing.tsx` | P | A classificar | Pendente |
| `src/features/legal/operator-details.tsx` | P | A classificar | Pendente |
| `src/features/marketing/index.tsx` | P | A classificar | Pendente |
| `src/features/marketplace/merchant-guide.tsx` | P | A classificar | Pendente |
| `src/features/marketplace/merchant-workspace.tsx` | P | A classificar | Pendente |
| `src/features/merchant-ai/control.css` | P | A classificar | Pendente |
| `src/features/merchant-ai/control.tsx` | P | A classificar | Pendente |
| `src/features/merchant-ai/credit-statement.tsx` | P | A classificar | Pendente |
| `src/features/merchant-ai/image-application.tsx` | P | A classificar | Pendente |
| `src/features/merchant-ai/topup-dialog.tsx` | P | A classificar | Pendente |
| `src/features/merchant-ai/wallet.css` | P | A classificar | Pendente |
| `src/features/merchant-ai/workspace.css` | P | A classificar | Pendente |
| `src/features/merchant-ai/workspace.tsx` | P | A classificar | Pendente |
| `src/features/onboarding/first-catalog.tsx` | P | A classificar | Pendente |
| `src/features/onboarding/lifetime-plan.css` | P | A classificar | Pendente |
| `src/features/onboarding/lifetime-plan.tsx` | P | A classificar | Pendente |
| `src/features/orders/merchant-orders.css` | P | A classificar | Pendente |
| `src/features/orders/merchant-orders.tsx` | P | A classificar | Pendente |
| `src/features/orders/order-contact.tsx` | P | A classificar | Pendente |
| `src/features/orders/order-details.tsx` | P | A classificar | Pendente |
| `src/features/orders/order-drawer.tsx` | P | A classificar | Pendente |
| `src/features/platform-subscription/integration-workspace.css` | P | A classificar | Pendente |
| `src/features/platform-subscription/public-plans.css` | P | A classificar | Pendente |
| `src/features/platform-subscription/public-plans.tsx` | P | A classificar | Pendente |
| `src/features/platform-subscription/resource-icon.tsx` | P | A classificar | Pendente |
| `src/features/platform-subscription/upgrade-marketplace.tsx` | P | A classificar | Pendente |
| `src/features/purchases/index.tsx` | P | A classificar | Pendente |
| `src/features/resale/page.tsx` | C | Ergonomia, navegação ou confirmação/tempo de movimento | Diff; homologação pendente |
| `src/features/resale/resale.css` | P | A classificar | Pendente |
| `src/features/security-foundation/private-preview.tsx` | P | A classificar | Pendente |
| `src/features/shipping/index.tsx` | P | A classificar | Pendente |
| `src/features/store-setup/index.tsx` | P | A classificar | Pendente |
| `src/features/store-setup/setup.css` | P | A classificar | Pendente |
| `src/features/storefront-checkout/bulk-shipping-editor.tsx` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/features/storefront-checkout/card-brick.tsx` | P | A classificar | Pendente |
| `src/features/storefront-checkout/checkout-form.tsx` | P | A classificar | Pendente |
| `src/features/storefront-checkout/merchant-delivery-mode.tsx` | P | A classificar | Pendente |
| `src/features/storefront-checkout/merchant-shipping.css` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/features/storefront-checkout/merchant-shipping.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/bag.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/classico/bag.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/classico/banner-carousel.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/banner-carousel.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/brand-icon.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/card-brick.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/card.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/catalog-checkout.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/checkout-form.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/classico.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/controls.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/classico/detail.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/detail.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/feedback.tsx` | I | Revisão estática inicial | Pendente |
| `src/features/storefront/layouts/classico/floating-contact.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/floating-contact.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/foundation.css` | I | Revisão estática inicial | Pendente |
| `src/features/storefront/layouts/classico/media.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/media.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/multi-variant-picker.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/multi-variant.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/photo-zoom.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/classico/photo-zoom.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/pix-checkout.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/product-information.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/classico/ripple-button.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/classico/storefront.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/bag.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/segments/bag.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/segments/banner-carousel.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/banner-carousel.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/brand-icon.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/card-brick.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/catalog-checkout.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/checkout-form.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/controls.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/segments/fashion-collections.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/feedback.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/floating-contact.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/floating-contact.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/foundation.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/media.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/media.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/multi-variant-picker.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/multi-variant.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/photo-zoom.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/segments/photo-zoom.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/pix-checkout.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/product-information.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/products.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/ripple-button.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/segments/segments.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/segments/storefront.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/bag.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/vitrine2/bag.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/vitrine2/banner-carousel.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/banner-carousel.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/card-brick.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/catalog-checkout.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/checkout-form.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/controls.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/vitrine2/detail.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/detail.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/feedback.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/floating-contact.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/floating-contact.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/foundation.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/header-bars.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/home.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/home.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/media.css` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/media.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/photo-zoom.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/layouts/vitrine2/photo-zoom.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/pix-checkout.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/product-information.tsx` | P | A classificar | Pendente |
| `src/features/storefront/layouts/vitrine2/ripple-button.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/features/storefront/shared/bag.tsx` | P | A classificar | Pendente |
| `src/features/storefront/shared/catalog-checkout.tsx` | P | A classificar | Pendente |
| `src/features/storefront/shared/resilient-image.tsx` | P | A classificar | Pendente |
| `src/features/storefront/shared/store-footer.css` | P | A classificar | Pendente |
| `src/features/storefront/shared/store-footer.tsx` | P | A classificar | Pendente |
| `src/features/storefront/shared/type.css` | P | A classificar | Pendente |
| `src/features/storefront/storefront.tsx` | P | A classificar | Pendente |
| `src/router.tsx` | P | A classificar | Pendente |
| `src/routes/__root.tsx` | I | Provider global, suporte e navegação: revisão de estrutura; validar sobreposição em jornadas | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/acesso.tsx` | I | Rota delega autenticação; preservar contrato de busca e validar estados | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/api.ai.ts` | P | A classificar | Pendente |
| `src/routes/api.billing.account.ts` | P | A classificar | Pendente |
| `src/routes/api.billing.reconcile.ts` | P | A classificar | Pendente |
| `src/routes/api.billing.webhook.ts` | P | A classificar | Pendente |
| `src/routes/api.commercial.ts` | P | A classificar | Pendente |
| `src/routes/api.control.accounts.ts` | P | A classificar | Pendente |
| `src/routes/api.control.bootstrap.ts` | P | A classificar | Pendente |
| `src/routes/api.control.commercial.ts` | P | A classificar | Pendente |
| `src/routes/api.health.ts` | P | A classificar | Pendente |
| `src/routes/api.integrations.callback.ts` | P | A classificar | Pendente |
| `src/routes/api.integrations.disconnect.ts` | P | A classificar | Pendente |
| `src/routes/api.integrations.start.ts` | P | A classificar | Pendente |
| `src/routes/api.integrations.status.ts` | P | A classificar | Pendente |
| `src/routes/api.media.ts` | P | A classificar | Pendente |
| `src/routes/api.revenda.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.catalog-order.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.checkout.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.mp-process.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.mp-webhook.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.offer.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.quote.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.readiness.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.shipment.ts` | P | A classificar | Pendente |
| `src/routes/api.storefront.status.ts` | P | A classificar | Pendente |
| `src/routes/checkout.tsx` | I | Redirecionamento para painel; sem animação própria | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/confirmar-email.tsx` | I | Delegação ao EmailLink; preservar noindex e no-referrer | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/conta.tsx` | C | Tempos explícitos de feedback e entrada | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/control.tsx` | I | Delegação a Control; manter validação de seção/loja | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/cookies.tsx` | I | Conteúdo legal estático; melhorar shell, sem movimento decorativo | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/index.tsx` | I | Delegação à landing; revisar jornada visual | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/l.$slug.tsx` | I | Alias 308; não introduzir transição artificial | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/loja.$slug.produto.$product.tsx` | I | Loader sem UI própria; preservar cancelamento e renderer do pai | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/loja.$slug.tsx` | I | Controlador de sacola/checkout; preservar negócio; validar três layouts | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/onboarding.tsx` | I | Delegação ao FirstCatalog; validar jornada | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/painel.tsx` | I | Gate sessão e delegação ao Merchant; validar loading/erro | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/privacidade.tsx` | I | Conteúdo legal estático; sem movimento decorativo | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/privacidade_.solicitacoes.tsx` | I | Canal legal; navegação do shell | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/recuperar-senha.tsx` | I | Delegação ao EmailLink; preservar segurança | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/revenda-entrada.tsx` | C | Feedback acessível da validação do link | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/revenda.tsx` | I | Delegação à revenda; validar pagamento e confirmação | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/routes/termos.tsx` | I | Conteúdo legal estático; preservar texto | Inspeção estática do arquivo; jornada ainda não homologada |
| `src/styles.css` | I | Revisão estática inicial | Pendente |
| `src/styles/brand.css` | P | A classificar | Pendente |
| `src/styles/merchant-tables.css` | P | A classificar | Pendente |
| `src/styles/settings-forms.css` | P | A classificar | Pendente |
| `src/ui/vitrina/action-feedback.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/action-feedback.tsx` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/ui/vitrina/admin-shell.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/admin-shell.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/dashboard.css` | P | A classificar | Pendente |
| `src/ui/vitrina/dashboard.tsx` | C | Ergonomia, navegação ou confirmação/tempo de movimento | Diff; homologação pendente |
| `src/ui/vitrina/dialog.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/management.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/merchant-operations.css` | P | A classificar | Pendente |
| `src/ui/vitrina/motion/animated-background.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/motion/interactions.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/motion/number-ticker.tsx` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/ui/vitrina/motion/progress.tsx` | I | Revisão estática inicial | Pendente |
| `src/ui/vitrina/motion/ripple-button.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/motion/selection.tsx` | I | Revisão estática inicial | Pendente |
| `src/ui/vitrina/motion/switch.tsx` | I | Revisão estática inicial | Pendente |
| `src/ui/vitrina/primitives.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/primitives.tsx` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/product-thumbnail.css` | P | A classificar | Pendente |
| `src/ui/vitrina/product-thumbnail.tsx` | P | A classificar | Pendente |
| `src/ui/vitrina/select.css` | P | A classificar | Pendente |
| `src/ui/vitrina/settings-shell.css` | P | A classificar | Pendente |
| `src/ui/vitrina/tokens.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/workspace-drawer.css` | C | Ver resumo da etapa e diff | Diff; CI e visual pendentes |
| `src/ui/vitrina/workspace-drawer.tsx` | I | Revisão estática inicial | Pendente |
| `src/ui/vitrina/workspace-list.css` | C | Refinamento contextual, gate CSS ou ergonomia; ver diff | Código alterado; homologação pendente |
| `src/lib/interaction-timing.ts` | C | Duração limitada e ondas concorrentes | Teste unitário incluído; execução pendente |
