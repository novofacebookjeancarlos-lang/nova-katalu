-- FELIPE / EVA / PG17 ONLY, NOT OFFICIAL MIGRATION.
-- A financial refund never changes physical stock by itself. Goods verified
-- still on premises may be reconciled by explicit owner confirmation, not
-- by inferring custody from payment state or an unshipped checkbox alone.
-- The ONLY inventory movement is public.commerce_apply_stock_operation.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.commerce_unshipped_inventory_confirmations(
 store_id uuid NOT NULL,
 order_id uuid NOT NULL,
 operation_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES auth.users(id),
 disposition text NOT NULL CHECK(disposition IN ('reservation_released','physical_restock_confirmed')),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 8 AND 240),
 confirmed_not_dispatched boolean NOT NULL CHECK(confirmed_not_dispatched=true),
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(store_id,order_id),
 UNIQUE(store_id,operation_id),
 FOREIGN KEY(store_id,order_id) REFERENCES public.orders(store_id,id)
);
ALTER TABLE public.commerce_unshipped_inventory_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_unshipped_inventory_confirmations
 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.commerce_unshipped_inventory_confirmations TO service_role;

-- Prevent a later inspected return from double-restocking a cancellation
-- already reconciled as physically retained on premises.
CREATE FUNCTION public.commerce_unshipped_rma_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NEW.restocked_quantity>OLD.restocked_quantity AND EXISTS (
  SELECT 1 FROM public.commerce_unshipped_inventory_confirmations c
  WHERE c.store_id=NEW.store_id AND c.order_id=NEW.order_id
    AND c.disposition='physical_restock_confirmed'
 ) THEN RAISE EXCEPTION 'STOCK_ORDER_ALREADY_RESTOCKED_AS_UNSHIPPED' USING errcode='42501'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.commerce_unshipped_rma_guard()
 FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER commerce_unshipped_rma_guard
 BEFORE UPDATE OF restocked_quantity ON public.storefront_return_items
 FOR EACH ROW EXECUTE FUNCTION public.commerce_unshipped_rma_guard();

CREATE FUNCTION public.commerce_confirm_unshipped_inventory(
 shop uuid,actor uuid,order_ref uuid,operation_id uuid,
 confirmed_not_dispatched boolean,reason text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 order_row public.orders%ROWTYPE;
 previous public.commerce_unshipped_inventory_confirmations%ROWTYPE;
 normalized_lines jsonb; effect text; disposition text;
BEGIN
 IF operation_id IS NULL OR order_ref IS NULL OR confirmed_not_dispatched IS DISTINCT FROM true
  OR reason IS NULL OR length(trim(reason)) NOT BETWEEN 8 AND 240
  OR auth.uid() IS DISTINCT FROM actor
  OR NOT commercial_private.owner_verified(shop,actor)
 THEN RAISE EXCEPTION 'STOCK_CONFIRMATION_DENIED' USING errcode='42501'; END IF;

 -- First acquire Adão/Roberto shared advisory lock, then store→order→SKU.
 PERFORM personalized_private.lock_shop(shop);
 PERFORM 1 FROM public.stores WHERE id=shop FOR UPDATE;
 SELECT * INTO order_row FROM public.orders
 WHERE id=order_ref AND store_id=shop AND channel='online' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'STOCK_ORDER_NOT_FOUND' USING errcode='42501';END IF;
 SELECT * INTO previous FROM public.commerce_unshipped_inventory_confirmations
 WHERE store_id=shop AND order_id=order_ref FOR UPDATE;
 IF FOUND THEN
  IF previous.operation_id IS DISTINCT FROM operation_id OR
    previous.actor_id IS DISTINCT FROM actor OR
    previous.reason IS DISTINCT FROM trim(reason)
  THEN RAISE EXCEPTION 'STOCK_RECONCILIATION_CONFLICT' USING errcode='23505';END IF;
  RETURN previous.disposition;
 END IF;

 -- No provider shipment or documented dispatch, including unknown fulfillment
 -- states. An existing shipping record requires human RMA/fulfillment review.
 IF order_row.status<>'canceled'
  OR order_row.payment_status NOT IN ('refunded','failed')
  OR order_row.fulfillment_status NOT IN ('pending','blocked','ready')
  OR EXISTS(SELECT 1 FROM public.storefront_shipments x
     WHERE x.store_id=shop AND x.order_id=order_ref)
  OR EXISTS(SELECT 1 FROM public.storefront_return_cases r
     WHERE r.store_id=shop AND r.order_id=order_ref)
 THEN RAISE EXCEPTION 'STOCK_PHYSICAL_CUSTODY_UNVERIFIED' USING errcode='42501';END IF;

 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'variant_id',line.variant,'quantity',line.quantity)),'[]'::jsonb)
 INTO normalized_lines FROM jsonb_to_recordset(order_row.items)
 AS line(variant uuid,quantity integer);
 IF jsonb_array_length(normalized_lines)=0 THEN
  RAISE EXCEPTION 'STOCK_ORDER_LINES_INVALID' USING errcode='22023';END IF;

 -- A reservation which never became a sale is only released, never received
 -- into physical inventory. An on-premises sold order receives once.
 IF order_row.stock_debited_at IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.commerce_stock_effects e
    WHERE e.store_id=shop AND e.order_id=order_ref
    AND e.action='sale' AND e.result='applied')
  THEN RAISE EXCEPTION 'STOCK_SALE_LEDGER_MISSING' USING errcode='42501';END IF;
  effect:=public.commerce_apply_stock_operation(
   shop,'online','unshipped:receive:'||order_ref::text,
   'receive',normalized_lines,order_ref);
  disposition:='physical_restock_confirmed';
 ELSE
  effect:=public.commerce_apply_stock_operation(
   shop,'online','unshipped:release:'||order_ref::text,
   'release',normalized_lines,order_ref);
  disposition:='reservation_released';
 END IF;
 IF effect NOT IN ('applied','already_released')
   OR (disposition='physical_restock_confirmed' AND effect<>'applied')
 THEN RAISE EXCEPTION 'STOCK_UNSHIPPED_RECONCILIATION_FAILED' USING errcode='42501';END IF;
 INSERT INTO public.commerce_unshipped_inventory_confirmations(
  store_id,order_id,operation_id,actor_id,disposition,reason,confirmed_not_dispatched)
 VALUES(shop,order_ref,operation_id,actor,disposition,trim(reason),true);
 RETURN disposition;
END $fn$;
REVOKE ALL ON FUNCTION public.commerce_confirm_unshipped_inventory(
 uuid,uuid,uuid,uuid,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commerce_confirm_unshipped_inventory(
 uuid,uuid,uuid,uuid,boolean,text) TO authenticated;
COMMIT;
