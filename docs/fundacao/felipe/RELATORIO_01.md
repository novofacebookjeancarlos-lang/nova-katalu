# AGENTE FELIPE — RELATÓRIO 01
**Escopo:** checkout Mercado Pago, entrega, pedidos e estoque; branch exclusiva `fundacao/felipe-commerce`. Base `b976c0f821c559b7ad1d2e4eb842b3004447890c`.

## Implementado e commitado
- Webhook MP recebe eventos de pagamentos anteriores mesmo com novas vendas desativadas; mantém checagem de ambiente, assinatura HMAC, recebedor, pedido e valor.
- HTTP 200 após registro da notificação; evita 204 no ACK de eventos confirmados.
- Validação da tentativa persistida: Pro, Pix e cartão; permite recuperar tentativa Pro de criação incerta com `creation_started_at`, sem disparar novo pagamento.
- Diagnóstico privado do checkout com motivos objetivos, endpoint autenticado e botão de verificação no painel de frete.
- Cotação informa CEP, medidas, ausência de serviços, conexão/ativação e falha do Melhor Envio; mantém retirada quando disponível.
- Salvamento do frete busca o rascunho atual antes de alterá-lo, confirma persistência por leitura e diferencia rascunho de publicação; confirma medidas após upsert.
- Checkout conserva Pro como padrão seguro quando Pix transparente não estiver ativo; mensagens do frete passam a usar o retorno do servidor.
- Preservados métodos MP Checkout Pro, Pix transparente, cartão tokenizado/3DS, cálculo de valores no backend, reservas e ledger já existentes.

## Bugs e riscos
- **Confirmado e parcialmente corrigido:** webhook MP bloqueado por flag no route; corrigido na branch. A RPC SQL `record_storefront_payment` ainda possui bloqueio próprio ligado a `storefront_checkout_runtime.enabled`: precisa da proposta SQL aprovada e aplicada posteriormente. Até lá não declarar correção ponta a ponta.
- **Confirmado:** envio do tema antigo no salvamento podia sobrescrever outras configurações; mitigado, sem garantia de concorrência atômica (proposta SQL separada).
- **Confirmado:** 4 de 5 tentativas Pro têm `preference_id` nulo, mas `creation_started_at` presente (leitura agregada); o webhook respeita a possibilidade de recuperação em andamento.
- **Observado:** conexão ME não implica frete pronto: exige ambiente compatível, CEP, pesos, medidas e serviço elegível; há filtro para volumes únicos. Mensagens melhoradas, homologação externa pendente.
- **Pendente:** reconciliação quando conexão OAuth é revogada/rotacionada, pagamento desconhecido, prova de pagamento end-to-end e salvamento simultâneo de vários painéis.

## Fundação comercial e estoque
- Autoridade atual: `variants.stock` por loja/variante, com SKU em `variants.sku`, `stock_adjustments`, `storefront_stock_reservations`, locks e `record_storefront_payment`.
- Pedidos já têm estados separados de `payment_status` e `fulfillment_status`; pagamento tardio sem estoque produz `paid_needs_review`, jamais libera expedição.
- `orders.channel` hoje aceita apenas `whatsapp` e `online`. Para marketplaces futuros: desenhar `channel` extensível com identificador idempotente por canal e sincronização por SKU, após aprovação. Não criar depósitos/estoque novo nesta missão.
- Avaliar SKU único por `(store_id, sku)` com normalização e inventário de duplicatas; `products.sku` e `variants.sku` coexistem, sem impor alteração destrutiva.
- Revogação de OAuth pode impedir a consulta do pagamento remoto; estudar vínculo histórico do recebedor e fila durável com isolamento entre tenants.

## Arquivos alterados (sem alterar arquivos Asaas nem infraestrutura)
- `src/routes/api.storefront.mp-webhook.ts`
- `src/routes/api.storefront.readiness.ts` (novo)
- `src/routes/api.storefront.quote.ts`
- `src/features/storefront-checkout/webhook-security.server.ts`
- `src/features/storefront-checkout/availability.server.ts`
- `src/features/storefront-checkout/merchant-shipping.tsx`
- `src/features/storefront-checkout/checkout-form.tsx`
- `tests/storefront-webhooks.test.mjs`
- `tests/storefront-availability.test.mjs`
- `tests/storefront-checkout.test.mjs`
- `docs/fundacao/felipe/2026-12-04_payment_webhook_closed_checkout.proposed.sql` (não aplicado)
- `docs/fundacao/felipe/2026-12-04_atomic_shipping_settings.proposed.sql` (não aplicado)
- Este relatório.

## Testes e bloqueios
- **Testes adicionados, NÃO EXECUTADOS:** webhook desativação/eventos antigos, HMAC/replay/associação de tentativas; disponibilidade do checkout; pagamento tardio com estoque insuficiente e bloqueio de fulfillment.
- Não foi possível clonar o repositório no executor local (DNS/rede GitHub indisponível). Sem checkout local completo/dependências não foi possível executar `npm ci`, `npm run check`, `npm test` ou `npm run build`. Nenhum CI de branch habilitado; aprovação do coordenador para executar workflow isolado é necessária. Não alegar teste aprovado ou homologação financeira.
- Testes ainda exigidos: Pix, cartão, 3DS simulado, Checkout Pro, dois compradores concorrentes, cupom, frete, retirada, cancelamento/chargeback, isolamento entre lojistas, token expirado e persistência concorrente.
- **Dependência P0 de coordenador:** revisar SQL de `record_storefront_payment`, reproduzir em DB isolado e autorizar migração oficial; desabilitar novas vendas precisa preservar webhook financeiro.
- **Dependência P1:** aprovar função atômica de edição `draft.settings`; coordenar integração cliente→RPC só após migração. Não modificar `src/lib/asaas.server.ts` (dependência compartilhada com Roberto).
- **Observação de escopo:** não implementei novos marketplaces, alterações estruturais de banco oficial ou redesenho do painel.

## Verificações de produção
- Consultas Supabase foram **somente SELECT/leitura de metadados e definições de funções**.
- Nenhum `INSERT/UPDATE/DELETE/DDL` executado no projeto remoto.
- Nenhuma cobrança real, merge, deploy, mudança no Worker ou alteração da plataforma antiga.
- A próxima etapa exige revisão do coordenador; não aplicar propostas SQL silenciosamente.
