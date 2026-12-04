-- AGENTE FELIPE — SOMENTE PROPOSTA PARA BANCO ISOLADO.
-- Não executar no projeto Supabase de produção; revisar com Adão/coordenador.
-- Preserva orders/variants/stock_adjustments como autoridade existente.
-- Requer backfill, policy e testes de concorrência em PostgreSQL real.

-- Único modelo de pedidos para todos os canais (sem segundo orders).
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_channel_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_channel_check
  CHECK (channel IN ('whatsapp','online','tiktok_shop','mercado_livre','shopee'));
ALTER TABLE public.orders
 ADD COLUMN channel_account_id text,
 ADD COLUMN external_order_id text,
 ADD COLUMN external_listing_id text;
CREATE UNIQUE INDEX IF NOT EXISTS orders_channel_external_once
 ON public.orders(store_id,channel,channel_account_id,external_order_id)
 WHERE channel IN ('tiktok_shop','mercado_livre','shopee')
   AND channel_account_id IS NOT NULL AND external_order_id IS NOT NULL;

-- Separar reembolso de movimentação física e registrar cada parcela.
CREATE TABLE public.storefront_refund_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 order_id uuid NOT NULL,
 provider text NOT NULL DEFAULT 'mercadopago' CHECK(provider='mercadopago'),
 provider_payment_id text NOT NULL,
 provider_refund_id text NOT NULL,
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 provider_status text NOT NULL CHECK(provider_status IN ('requested','approved','rejected','reversed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (store_id,order_id) REFERENCES public.orders(store_id,id),
 UNIQUE(provider,provider_payment_id,provider_refund_id)
);
CREATE INDEX storefront_refunds_by_order ON public.storefront_refund_events(store_id,order_id);
ALTER TABLE public.storefront_refund_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_refund_events FROM PUBLIC,anon,authenticated;

-- O status atual de pagamento não comporta reembolso parcial.
-- Atualizar UI e relatórios antes de habilitar este novo estado.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_status_check
 CHECK(payment_status IN ('pending','paid','partially_refunded','failed','refunded','disputed'));

-- Inspeção de devolução é fluxo diferente de financeiro (inclusive chargeback).
CREATE TABLE public.storefront_return_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 order_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('requested','approved','in_transit',
   'received','inspected','restocked','damaged','lost','rejected')),
 requested_at timestamptz NOT NULL DEFAULT now(),
 inspected_at timestamptz,
 FOREIGN KEY (store_id,order_id) REFERENCES public.orders(store_id,id)
);
CREATE TABLE public.storefront_return_items (
 return_id uuid NOT NULL REFERENCES public.storefront_return_cases(id),
 store_id uuid NOT NULL,
 order_id uuid NOT NULL,
 variant_id uuid NOT NULL,
 requested_quantity integer NOT NULL CHECK(requested_quantity>0),
 received_quantity integer NOT NULL DEFAULT 0 CHECK(received_quantity>=0),
 restock_approved_quantity integer NOT NULL DEFAULT 0 CHECK(restock_approved_quantity>=0),
 condition text CHECK(condition IN ('resellable','damaged','lost','unknown')),
 PRIMARY KEY(return_id,variant_id),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id),
 FOREIGN KEY(store_id,variant_id) REFERENCES public.variants(store_id,id),
 CHECK(restock_approved_quantity<=received_quantity),
 CHECK(received_quantity<=requested_quantity)
);
ALTER TABLE public.storefront_return_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_return_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_return_cases,public.storefront_return_items FROM PUBLIC,anon,authenticated;

-- Existing stock_adjustments is the audit ledger. Add economic event key
-- to allow later unified stock RPC and idempotent shipment/return movements.
ALTER TABLE public.stock_adjustments
 ADD COLUMN origin_channel text,
 ADD COLUMN origin_event_key text;
CREATE UNIQUE INDEX IF NOT EXISTS stock_adjustments_origin_once
 ON public.stock_adjustments(store_id,variant_id,origin_channel,origin_event_key)
 WHERE origin_channel IS NOT NULL AND origin_event_key IS NOT NULL;

-- AUDIT REQUIRED BEFORE ANY APPROVAL:
-- 1. Legacy functions adjust_catalog_stock, ai_apply_creation,
--    bling_apply_product_snapshot, record_storefront_payment,
--    save_catalog_product_details and save_catalog_product_offer change variants.
-- 2. Product details/offer writers do not always record stock_adjustments.
-- 3. Transactional stock authority must be reused from ONE PostgreSQL RPC,
--    with variant-level lock in ascending UUID order and one event key per effect.
-- 4. Each order channel stores its own external account+order ID, not a
--    second independent stock total. Inventory by warehouse is FUTURE scope.
-- 5. Never restock shipped items just because a refund/chargeback occurred;
--    require recorded physical receipt, inspection and resellable condition.
-- 6. After dispute resolution re-read official provider status and maintain
--    a full audit trail; stale 'approved' notifications cannot undo disputes.
-- 7. Test 2 simultaneous sales, duplicate variants, repeated returns,
--    over-return, partial refund, cross-tenant, channel idempotency.
