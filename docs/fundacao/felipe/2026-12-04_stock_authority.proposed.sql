-- AGENTE FELIPE: isolated candidate, never applied to Supabase production.
-- Install AFTER 2026-12-04_orders_returns_channels.proposed.sql
-- and BEFORE 2026-12-04_payment_webhook_closed_checkout.proposed.sql.
-- Existing variants.stock remains the ONLY on-hand physical balance.
-- All effects/locks are in one PostgreSQL transaction. No HTTP.
CREATE TABLE public.commerce_stock_effects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id),
 channel text NOT NULL REFERENCES public.commerce_channels(code),
 event_key text NOT NULL CHECK(length(trim(event_key)) BETWEEN 8 AND 150),
 action text NOT NULL CHECK(action IN
  ('reserve','release','sale','receive','adjust','return','loss','erp_set')),
 order_id uuid,
 return_id uuid,
 request_hash text NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 result text NOT NULL DEFAULT 'processing'
  CHECK(result IN ('processing','applied','insufficient','already_released','needs_review')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(store_id,channel,event_key),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id),
 FOREIGN KEY(return_id,store_id,order_id)
  REFERENCES public.storefront_return_cases(id,store_id,order_id)
);
CREATE INDEX commerce_stock_effects_order ON public.commerce_stock_effects(store_id,order_id)
 WHERE order_id IS NOT NULL;
-- Economic identity comes from the purchased order, NOT caller-supplied event keys.
-- A second attempt to debit the same purchase fails closed before duplicate stock is committed.
CREATE UNIQUE INDEX commerce_stock_one_completed_sale ON public.commerce_stock_effects(store_id,order_id)
 WHERE action='sale' AND order_id IS NOT NULL AND result='applied';
ALTER TABLE public.commerce_stock_effects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_stock_effects FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.commerce_stock_effects TO service_role;

-- A physical inventory loss may invalidate customer reservations. Track affected
-- holds for remediation rather than falsifying the on-hand physical count.
CREATE TABLE public.commerce_stock_reservation_incidents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL,
 order_id uuid NOT NULL,
 variant_id uuid NOT NULL,
 source_event_id uuid NOT NULL REFERENCES public.commerce_stock_effects(id),
 reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state text NOT NULL DEFAULT 'needs_review' CHECK(state IN ('needs_review','resolved')),
 UNIQUE(source_event_id,store_id,order_id,variant_id),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id),
 FOREIGN KEY(store_id,variant_id) REFERENCES public.variants(store_id,id)
);
ALTER TABLE public.commerce_stock_reservation_incidents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_stock_reservation_incidents FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.commerce_stock_reservation_incidents TO service_role;

CREATE TABLE public.commerce_stock_effect_items (
 effect_id uuid NOT NULL REFERENCES public.commerce_stock_effects(id),
 store_id uuid NOT NULL,
 variant_id uuid NOT NULL,
 requested_quantity integer NOT NULL,
 delta integer NOT NULL,
 balance_after integer NOT NULL CHECK(balance_after>=0),
 PRIMARY KEY(effect_id,variant_id),
 FOREIGN KEY(store_id,variant_id) REFERENCES public.variants(store_id,id)
);
ALTER TABLE public.commerce_stock_effect_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_stock_effect_items FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.commerce_stock_effect_items TO service_role;

ALTER TABLE public.variants
 ADD COLUMN safety_stock integer NOT NULL DEFAULT 0 CHECK(safety_stock>=0);
ALTER TABLE public.storefront_return_items
 ADD COLUMN restocked_quantity integer NOT NULL DEFAULT 0
 CHECK(restocked_quantity>=0 AND restocked_quantity<=restock_approved_quantity);

CREATE OR REPLACE FUNCTION public.commerce_apply_stock_operation(
 p_shop uuid,p_channel text,p_event_key text,p_action text,p_lines jsonb,
 p_order uuid DEFAULT NULL,p_held_until timestamptz DEFAULT NULL,p_return uuid DEFAULT NULL
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $function$
DECLARE
 request_hash text; prior public.commerce_stock_effects%rowtype;
 variant_row public.variants%rowtype; line record; held bigint; expected_delta bigint;
 current_result text:='applied'; current_stock integer; return_line public.storefront_return_items%rowtype;
BEGIN
 IF p_shop IS NULL OR p_channel IS NULL OR p_event_key IS NULL
   OR length(trim(p_event_key)) NOT BETWEEN 8 AND 150
   OR p_action NOT IN ('reserve','release','sale','receive','adjust','return','loss','erp_set')
   OR p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines)<1
   OR jsonb_array_length(p_lines)>500 THEN
   RAISE EXCEPTION 'STOCK_OPERATION_INVALID';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.commerce_channels WHERE code=p_channel)
    OR (p_order IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.orders
         WHERE store_id=p_shop AND id=p_order)) THEN
   RAISE EXCEPTION 'STOCK_CHANNEL_OR_ORDER_INVALID';
 END IF;
 IF (p_action IN ('reserve','release','sale','return') AND p_order IS NULL)
    OR (p_action='return' AND p_return IS NULL)
    OR (p_action<>'return' AND p_return IS NOT NULL)
    OR (p_action='reserve' AND (p_held_until IS NULL
        OR p_held_until<=clock_timestamp() OR p_held_until>clock_timestamp()+interval '1 hour')) THEN
   RAISE EXCEPTION 'STOCK_OPERATION_CONTEXT_INVALID';
 END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_lines) AS line(variant_id uuid,quantity bigint)
   WHERE variant_id IS NULL OR quantity IS NULL
      OR (quantity=0 AND p_action<>'erp_set') OR abs(quantity)>2147483647
      OR (p_action NOT IN ('adjust','erp_set') AND quantity<0)) THEN
   RAISE EXCEPTION 'STOCK_LINE_INVALID';
 END IF;
 -- Lock tenant row before SKUs, matching metadata writers and catalog triggers.
 -- This avoids a store/SKU inversion when a sale overlaps a merchant edit.
 PERFORM 1 FROM public.stores WHERE id=p_shop FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'STOCK_STORE_UNKNOWN'; END IF;
 request_hash:=encode(sha256(convert_to(jsonb_build_array(p_action,p_order,p_return,p_held_until,p_lines)::text,'UTF8')),'hex');
 INSERT INTO public.commerce_stock_effects(
   store_id,channel,event_key,action,order_id,return_id,request_hash)
 VALUES(p_shop,p_channel,p_event_key,p_action,p_order,p_return,request_hash)
 ON CONFLICT(store_id,channel,event_key) DO NOTHING
 RETURNING * INTO prior;
 IF NOT FOUND THEN
   SELECT * INTO prior FROM public.commerce_stock_effects
   WHERE store_id=p_shop AND channel=p_channel AND event_key=p_event_key FOR UPDATE;
   IF NOT FOUND OR prior.request_hash<>request_hash OR prior.action<>p_action
      THEN RAISE EXCEPTION 'STOCK_IDEMPOTENCY_COLLISION'; END IF;
   RETURN prior.result;
 END IF;
 IF p_action='return' THEN
   PERFORM 1 FROM public.storefront_return_cases
    WHERE id=p_return AND store_id=p_shop AND order_id=p_order
      AND state IN ('inspected','restocked') FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'STOCK_PHYSICAL_RETURN_NOT_INSPECTED'; END IF;
 END IF;

 -- Pass 1: aggregate historical duplicate variants and acquire ALL row locks
 -- in deterministic UUID order before any quantity change.
 FOR line IN
   SELECT variant_id,sum(quantity)::bigint AS qty
   FROM jsonb_to_recordset(p_lines) AS line(variant_id uuid,quantity bigint)
   GROUP BY variant_id ORDER BY variant_id
 LOOP
   IF line.variant_id IS NULL OR line.qty IS NULL
      OR (line.qty=0 AND p_action<>'erp_set')
      OR abs(line.qty)>2147483647 OR (p_action NOT IN ('adjust','erp_set') AND line.qty<0) THEN
     RAISE EXCEPTION 'STOCK_LINE_AGGREGATE_INVALID';
   END IF;
   SELECT * INTO variant_row FROM public.variants
    WHERE store_id=p_shop AND id=line.variant_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'STOCK_VARIANT_TENANT_MISMATCH'; END IF;
   IF p_action IN ('reserve','sale','loss','adjust','erp_set') THEN
     SELECT coalesce(sum(r.quantity),0) INTO held
     FROM public.storefront_stock_reservations r
     WHERE r.store_id=p_shop AND r.variant_id=line.variant_id
       AND (p_order IS NULL OR r.order_id<>p_order)
       AND r.consumed_at IS NULL AND r.released_at IS NULL
       AND r.held_until>clock_timestamp();
   ELSE held:=0; END IF;
   IF p_action IN ('reserve','sale') AND
      variant_row.stock::bigint-held-variant_row.safety_stock < line.qty THEN
     current_result:='insufficient';
   ELSIF p_action='loss' AND variant_row.stock < line.qty THEN
     current_result:='insufficient'; -- physical shortage only; reserved units tracked below
   ELSIF p_action='adjust' AND
      variant_row.stock::bigint+line.qty < held+variant_row.safety_stock THEN
     current_result:='insufficient';
   ELSIF p_action='erp_set' AND
      line.qty < held+variant_row.safety_stock THEN
     current_result:='insufficient';
   END IF;
   IF p_action='return' THEN
     SELECT * INTO return_line FROM public.storefront_return_items
      WHERE return_id=p_return AND store_id=p_shop AND order_id=p_order
        AND variant_id=line.variant_id FOR UPDATE;
     IF NOT FOUND OR return_line.condition<>'resellable'
       OR return_line.received_quantity<return_line.restocked_quantity+line.qty
       OR return_line.restock_approved_quantity<return_line.restocked_quantity+line.qty
     THEN RAISE EXCEPTION 'STOCK_PHYSICAL_RETURN_NOT_ELIGIBLE'; END IF;
   END IF;
   IF p_action='release' AND NOT EXISTS (
      SELECT 1 FROM public.storefront_stock_reservations r
      WHERE r.store_id=p_shop AND r.order_id=p_order
        AND r.variant_id=line.variant_id AND r.consumed_at IS NULL
        AND r.released_at IS NULL) THEN
     current_result:='already_released';
   END IF;
 END LOOP;
 IF current_result='insufficient' THEN
   UPDATE public.commerce_stock_effects SET result=current_result WHERE id=prior.id;
   RETURN current_result; -- no partial stock movement
 END IF;

 -- Pass 2: perform physical effects and audit them in same transaction.
 FOR line IN
   SELECT variant_id,sum(quantity)::bigint AS qty
   FROM jsonb_to_recordset(p_lines) AS line(variant_id uuid,quantity bigint)
   GROUP BY variant_id ORDER BY variant_id
 LOOP
   SELECT stock INTO current_stock FROM public.variants
     WHERE store_id=p_shop AND id=line.variant_id;
   expected_delta:=CASE p_action
     WHEN 'sale' THEN -line.qty
     WHEN 'loss' THEN -line.qty
     WHEN 'receive' THEN line.qty
     WHEN 'adjust' THEN line.qty
     WHEN 'return' THEN line.qty
     WHEN 'erp_set' THEN line.qty-current_stock
     ELSE 0 END;
   IF p_action='reserve' THEN
     IF line.qty>999 THEN RAISE EXCEPTION 'STOCK_RESERVATION_QUANTITY_TOO_HIGH'; END IF;
     INSERT INTO public.storefront_stock_reservations(
       store_id,order_id,variant_id,quantity,held_until)
     VALUES(p_shop,p_order,line.variant_id,line.qty::integer,p_held_until)
     ON CONFLICT(store_id,order_id,variant_id) DO NOTHING;
     IF NOT FOUND THEN RAISE EXCEPTION 'STOCK_RESERVATION_ALREADY_EXISTS'; END IF;
   ELSIF p_action='release' THEN
     UPDATE public.storefront_stock_reservations
       SET released_at=clock_timestamp()
     WHERE store_id=p_shop AND order_id=p_order AND variant_id=line.variant_id
       AND consumed_at IS NULL AND released_at IS NULL;
   ELSE
     IF current_stock::bigint+expected_delta<0 OR
        current_stock::bigint+expected_delta>2147483647 THEN
       RAISE EXCEPTION 'STOCK_OVERFLOW_OR_NEGATIVE';
     END IF;
     UPDATE public.variants SET stock=stock+expected_delta::integer
     WHERE store_id=p_shop AND id=line.variant_id
     RETURNING stock INTO current_stock;
     IF p_action='sale' THEN
       UPDATE public.storefront_stock_reservations SET consumed_at=clock_timestamp()
       WHERE store_id=p_shop AND order_id=p_order AND variant_id=line.variant_id
         AND consumed_at IS NULL AND released_at IS NULL;
     ELSIF p_action='return' THEN
       UPDATE public.storefront_return_items SET restocked_quantity=restocked_quantity+line.qty::integer
       WHERE return_id=p_return AND store_id=p_shop AND order_id=p_order
         AND variant_id=line.variant_id;
     END IF;
     IF p_action='loss' THEN
       INSERT INTO public.commerce_stock_reservation_incidents(
          store_id,order_id,variant_id,source_event_id)
       SELECT r.store_id,r.order_id,r.variant_id,prior.id
       FROM public.storefront_stock_reservations r
       WHERE r.store_id=p_shop AND r.variant_id=line.variant_id
         AND r.held_until>clock_timestamp()
         AND r.consumed_at IS NULL AND r.released_at IS NULL
       ON CONFLICT DO NOTHING;
     END IF;
     IF expected_delta<>0 THEN
       INSERT INTO public.stock_adjustments(
         store_id,variant_id,delta,balance,reason,origin_channel,origin_event_key)
       VALUES(p_shop,line.variant_id,expected_delta::integer,current_stock,
         left(p_action||' '||p_event_key,160),p_channel,p_event_key);
     END IF;
   END IF;
   INSERT INTO public.commerce_stock_effect_items(
     effect_id,store_id,variant_id,requested_quantity,delta,balance_after)
   VALUES(prior.id,p_shop,line.variant_id,line.qty::integer,
     expected_delta::integer,current_stock);
 END LOOP;
 UPDATE public.commerce_stock_effects SET result=current_result WHERE id=prior.id;
 RETURN current_result;
END $function$;
REVOKE ALL ON FUNCTION public.commerce_apply_stock_operation(
 uuid,text,text,text,jsonb,uuid,timestamptz,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commerce_apply_stock_operation(
 uuid,text,text,text,jsonb,uuid,timestamptz,uuid)
 TO service_role;

-- A single central function now exists, but legacy mutation RPCs must be
-- redirected only after owners approve patches. Do not claim complete adoption.


-- Existing manual-stock entry point stays compatible, but new UI passes a
-- stable operation UUID to the shared stock authority so response loss does not
-- debit the same stock twice.
CREATE OR REPLACE FUNCTION public.adjust_catalog_stock_with_operation(
 shop uuid,variation uuid,quantity integer,reason text,operation_id uuid
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE outcome text; balance integer; event_key text; note text;
BEGIN
 IF NOT public.owns_store(shop) OR operation_id IS NULL THEN
   RAISE EXCEPTION 'Loja indisponível'; END IF;
 IF quantity IS NULL OR quantity=0 OR reason IS NULL
   OR length(trim(reason)) NOT BETWEEN 1 AND 160 THEN
   RAISE EXCEPTION 'Informe quantidade e motivo'; END IF;
 event_key:='manual:'||operation_id::text;
 note:=trim(reason);
 outcome:=public.commerce_apply_stock_operation(
   shop,'online',event_key,'adjust',
   jsonb_build_array(jsonb_build_object('variant_id',variation,'quantity',quantity)));
 IF outcome<>'applied' THEN
   RAISE EXCEPTION 'Estoque insuficiente ou movimentação indisponível'; END IF;
 UPDATE public.stock_adjustments adj SET reason=note
 WHERE adj.store_id=shop AND adj.variant_id=variation
   AND adj.origin_channel='online' AND adj.origin_event_key=event_key
   AND (adj.reason=note OR adj.reason LIKE 'adjust manual:%');
 IF NOT FOUND THEN
   RAISE EXCEPTION 'Operação repetida com dados divergentes'; END IF;
 SELECT stock INTO balance FROM public.variants
 WHERE store_id=shop AND id=variation;
 IF balance IS NULL THEN RAISE EXCEPTION 'Variação indisponível'; END IF;
 RETURN balance;
END $function$;
REVOKE ALL ON FUNCTION public.adjust_catalog_stock_with_operation(uuid,uuid,integer,text,uuid)
 FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.adjust_catalog_stock_with_operation(uuid,uuid,integer,text,uuid)
 TO authenticated;

-- Legacy signature retained to avoid breaking existing clients; UI switches to
-- the stable-ID version. Old clients have weaker request-retry guarantees.
CREATE OR REPLACE FUNCTION public.adjust_catalog_stock(
 shop uuid,variation uuid,quantity integer,reason text
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
BEGIN
 RETURN public.adjust_catalog_stock_with_operation(shop,variation,quantity,reason,gen_random_uuid());
END $function$;
REVOKE ALL ON FUNCTION public.adjust_catalog_stock(uuid,uuid,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.adjust_catalog_stock(uuid,uuid,integer,text) TO authenticated;
