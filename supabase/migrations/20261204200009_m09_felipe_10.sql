-- AGENTE FELIPE — SOMENTE PROPOSTA PARA BANCO ISOLADO.
-- Não executar no projeto Supabase de produção; revisar com Adão/coordenador.
-- Preserva orders/variants/stock_adjustments como autoridade existente.
-- Requer backfill, policy e testes de concorrência em PostgreSQL real.

-- Generic channel registry; never replace the existing orders or variants tables.
CREATE TABLE public.commerce_channels (
 code text PRIMARY KEY CHECK(code ~ '^[a-z][a-z0-9_]{1,47}$'),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 2 AND 120),
 native boolean NOT NULL DEFAULT false
);
INSERT INTO public.commerce_channels(code,name,native) VALUES
 ('online','Katáluu Loja Virtual',true),('whatsapp','WhatsApp',true),
 ('tiktok_shop','TikTok Shop',false),('mercado_livre','Mercado Livre',false),
 ('shopee','Shopee',false),('amazon','Amazon',false),('meta','Meta',false);
ALTER TABLE public.commerce_channels ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_channels FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.commerce_channels TO service_role;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_channel_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_channel_pattern
 CHECK(channel ~ '^[a-z][a-z0-9_]{1,47}$');
ALTER TABLE public.orders ADD CONSTRAINT orders_channel_registered
 FOREIGN KEY(channel) REFERENCES public.commerce_channels(code);
ALTER TABLE public.orders
 ADD COLUMN channel_account_id text,
 ADD COLUMN external_order_id text;
ALTER TABLE public.orders ADD CONSTRAINT orders_external_identity_complete CHECK(
 (channel IN ('online','whatsapp') AND channel_account_id IS NULL AND external_order_id IS NULL)
 OR
 (channel NOT IN ('online','whatsapp')
  AND channel_account_id IS NOT NULL AND length(trim(channel_account_id)) BETWEEN 1 AND 200
  AND external_order_id IS NOT NULL AND length(trim(external_order_id)) BETWEEN 1 AND 200)
);
CREATE UNIQUE INDEX orders_external_channel_key ON public.orders
 (store_id,channel,channel_account_id,external_order_id)
 WHERE channel NOT IN ('online','whatsapp');

-- A purchase may contain multiple marketplace listings, one per line.
CREATE TABLE public.commerce_order_listings (
 store_id uuid NOT NULL,order_id uuid NOT NULL,
 line_index integer NOT NULL CHECK(line_index>=0),
 variant_id uuid NOT NULL,
 external_listing_id text NOT NULL CHECK(length(trim(external_listing_id)) BETWEEN 1 AND 200),
 external_product_id text,
 warehouse_id uuid, -- Future only; NO warehouse inventory balance here.
 PRIMARY KEY(store_id,order_id,line_index),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id),
 FOREIGN KEY(store_id,variant_id) REFERENCES public.variants(store_id,id)
);
ALTER TABLE public.commerce_order_listings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_order_listings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.commerce_order_listings TO service_role;

-- Monetary refunds are immutable facts separate from physical returns.
CREATE TABLE public.storefront_refund_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 merchant_id text NOT NULL CHECK(merchant_id ~ '^[0-9]{1,24}$'),
 store_id uuid NOT NULL,order_id uuid NOT NULL,
 provider text NOT NULL DEFAULT 'mercadopago' CHECK(provider='mercadopago'),
 provider_payment_id text NOT NULL CHECK(provider_payment_id ~ '^[0-9]{1,24}$'),
 provider_refund_id text NOT NULL CHECK(length(trim(provider_refund_id)) BETWEEN 1 AND 130),
 amount_cents integer NOT NULL CHECK(amount_cents>0),
 provider_status text NOT NULL CHECK(provider_status IN ('requested','approved','rejected','reversed')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id),
 -- Each status is a new immutable fact; same refund identity and amount
 -- can be observed moving from requested to approved/reversed.
 UNIQUE(provider,environment,merchant_id,provider_payment_id,provider_refund_id,provider_status)
);
CREATE INDEX storefront_refunds_by_order ON public.storefront_refund_events(store_id,order_id);
ALTER TABLE public.storefront_refund_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_refund_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.storefront_refund_events TO service_role;

-- O status atual de pagamento não comporta reembolso parcial.
-- Atualizar UI e relatórios antes de habilitar este novo estado.
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_status_check
 CHECK(payment_status IN ('pending','paid','partially_refunded','failed','refunded','disputed'));

-- Every physical return remains tied to the exact store/order and purchased SKU.
CREATE TABLE public.storefront_return_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL,order_id uuid NOT NULL,
 state text NOT NULL CHECK(state IN ('requested','approved','in_transit',
   'received','inspected','restocked','damaged','lost','rejected')),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 inspected_at timestamptz,
 UNIQUE(id,store_id,order_id),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id)
);
CREATE TABLE public.storefront_return_items (
 return_id uuid NOT NULL,
 store_id uuid NOT NULL,order_id uuid NOT NULL,
 variant_id uuid NOT NULL,
 requested_quantity integer NOT NULL CHECK(requested_quantity>0),
 received_quantity integer NOT NULL DEFAULT 0 CHECK(received_quantity>=0),
 restock_approved_quantity integer NOT NULL DEFAULT 0 CHECK(restock_approved_quantity>=0),
 condition text NOT NULL DEFAULT 'unknown'
   CHECK(condition IN ('resellable','damaged','lost','unknown')),
 PRIMARY KEY(return_id,variant_id),
 FOREIGN KEY(return_id,store_id,order_id)
   REFERENCES public.storefront_return_cases(id,store_id,order_id),
 FOREIGN KEY(store_id,variant_id) REFERENCES public.variants(store_id,id),
 CHECK(restock_approved_quantity<=received_quantity),
 CHECK(received_quantity<=requested_quantity),
 CHECK(restock_approved_quantity=0 OR condition='resellable')
);
ALTER TABLE public.storefront_return_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_return_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storefront_return_cases,public.storefront_return_items FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.storefront_return_cases,public.storefront_return_items TO service_role;

-- Concurrent return-case inserts serialize on the purchased order row.
CREATE OR REPLACE FUNCTION public.commerce_return_check_quantity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE purchased bigint; already_requested bigint; original public.orders%rowtype;
BEGIN
 SELECT * INTO original FROM public.orders WHERE id=NEW.order_id AND store_id=NEW.store_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de devolução inválido'; END IF;
 SELECT coalesce(sum((line->>'quantity')::bigint),0) INTO purchased
 FROM jsonb_array_elements(original.items) line
 WHERE line->>'variant'=NEW.variant_id::text;
 SELECT coalesce(sum(requested_quantity),0) INTO already_requested
 FROM public.storefront_return_items
 WHERE store_id=NEW.store_id AND order_id=NEW.order_id AND variant_id=NEW.variant_id
   AND (TG_OP='INSERT' OR return_id<>NEW.return_id);
 IF purchased<=0 OR already_requested+NEW.requested_quantity>purchased
 THEN RAISE EXCEPTION 'Quantidade devolvida supera itens comprados'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.commerce_return_check_quantity() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commerce_return_check_quantity() TO service_role;
CREATE TRIGGER commerce_return_quantity_guard
BEFORE INSERT OR UPDATE OF requested_quantity,variant_id,order_id,store_id
ON public.storefront_return_items
FOR EACH ROW EXECUTE FUNCTION public.commerce_return_check_quantity();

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
