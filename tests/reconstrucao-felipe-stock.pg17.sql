-- Real PostgreSQL 17, exact same stock movement authority for WhatsApp
-- sale, stock hold, cancellation, idempotent retry and inspected RMA return.
-- Deliberately do not mint paid evidence or call Asaas/MP APIs.
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','service_role',false);

DO $stock$
DECLARE
 shop uuid; selected_variant_id uuid; on_hand integer; order_a uuid; order_b uuid;
 return_id uuid:=gen_random_uuid(); lines jsonb; result text;
BEGIN
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 SELECT v.id,v.stock INTO selected_variant_id,on_hand FROM public.variants v
 JOIN public.products p ON p.id=v.product_id AND p.store_id=shop
 WHERE v.store_id=shop AND v.stock=1 ORDER BY v.id LIMIT 1;
 IF selected_variant_id IS NULL OR on_hand<>1 THEN RAISE EXCEPTION 'FELIPE_STOCK_FIXTURE_MISSING';END IF;
 lines:=jsonb_build_array(jsonb_build_object('variant_id',selected_variant_id,'quantity',1));
 INSERT INTO public.orders(store_id,channel,status,buyer,total_cents,items,request_id)
 VALUES(shop,'whatsapp','requested','Cliente A',1900,
  jsonb_build_array(jsonb_build_object('variant',selected_variant_id,'quantity',1)),gen_random_uuid())
 RETURNING id INTO order_a;
 INSERT INTO public.orders(store_id,channel,status,buyer,total_cents,items,request_id)
 VALUES(shop,'whatsapp','requested','Cliente B',1900,
  jsonb_build_array(jsonb_build_object('variant',selected_variant_id,'quantity',1)),gen_random_uuid())
 RETURNING id INTO order_b;

 result:=public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:reserve:'||order_a::text,'reserve',lines,order_a,clock_timestamp()+interval '20 minutes');
 IF result<>'applied' THEN RAISE EXCEPTION 'FELIPE_STOCK_RESERVATION_DENIED: %',result;END IF;
 result:=public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:reserve:'||order_b::text,'reserve',lines,order_b,clock_timestamp()+interval '20 minutes');
 IF result<>'insufficient' THEN RAISE EXCEPTION 'FELIPE_LAST_STOCK_DOUBLE_RESERVED: %',result;END IF;
 result:=public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:release:'||order_a::text,'release',lines,order_a);
 IF result<>'applied' THEN RAISE EXCEPTION 'FELIPE_RELEASE_FAILED';END IF;
 IF public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:release:'||order_a::text,'release',lines,order_a)<>'applied'
 THEN RAISE EXCEPTION 'FELIPE_RELEASE_RETRY_NOT_IDEMPOTENT';END IF;
 result:=public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:sale:'||order_b::text,'sale',lines,order_b);
 IF result<>'applied' THEN RAISE EXCEPTION 'FELIPE_STOCK_SALE_FAILED: %',result;END IF;
 IF public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:sale:'||order_b::text,'sale',lines,order_b)<>'applied'
 THEN RAISE EXCEPTION 'FELIPE_STOCK_DOUBLE_DEBIT_ON_REPLAY';END IF;
 SELECT stock INTO on_hand FROM public.variants WHERE id=selected_variant_id AND store_id=shop;
 IF on_hand<>0 THEN RAISE EXCEPTION 'FELIPE_STOCK_NOT_DEBITED_ONCE: %',on_hand; END IF;
 result:=public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:late-sale:'||order_a::text,'sale',lines,order_a);
 IF result<>'insufficient' THEN RAISE EXCEPTION 'FELIPE_NEGATIVE_STOCK_ALLOWED';END IF;
 INSERT INTO public.storefront_return_cases(id,store_id,order_id,state,inspected_at)
 VALUES(return_id,shop,order_b,'inspected',clock_timestamp());
 INSERT INTO public.storefront_return_items(
  return_id,store_id,order_id,variant_id,requested_quantity,
  received_quantity,restock_approved_quantity,condition)
 VALUES(return_id,shop,order_b,selected_variant_id,1,1,1,'resellable');
 result:=public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:physical-return:'||return_id::text,
  'return',lines,order_b,NULL,return_id);
 IF result<>'applied' THEN RAISE EXCEPTION 'FELIPE_INSPECTED_RETURN_DENIED: %',result;END IF;
 IF public.commerce_apply_stock_operation(shop,'whatsapp',
  'felipe:physical-return:'||return_id::text,
  'return',lines,order_b,NULL,return_id)<>'applied'
 THEN RAISE EXCEPTION 'FELIPE_RETURN_RETRY_NOT_IDEMPOTENT';END IF;
 SELECT stock INTO on_hand FROM public.variants WHERE id=selected_variant_id AND store_id=shop;
 IF on_hand<>1 THEN RAISE EXCEPTION 'FELIPE_RETURN_RESTOCKED_INCORRECTLY';END IF;
 BEGIN
  PERFORM public.commerce_apply_stock_operation(shop,'whatsapp',
   'felipe:duplicate-return:'||return_id::text,
   'return',lines,order_b,NULL,return_id);
  RAISE EXCEPTION 'FELIPE_SECOND_RETURN_ACCEPTED';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='FELIPE_SECOND_RETURN_ACCEPTED' THEN RAISE;END IF;
  IF SQLERRM NOT LIKE 'STOCK_PHYSICAL_RETURN_NOT_ELIGIBLE%'
  THEN RAISE; END IF;
 END;
 IF (SELECT count(*) FROM public.commerce_stock_effects e
  WHERE e.store_id=shop AND e.order_id=order_b AND e.action='sale'
    AND e.result='applied')<>1
 THEN RAISE EXCEPTION 'FELIPE_DUPLICATE_SALE_LEDGER';END IF;
END $stock$;
