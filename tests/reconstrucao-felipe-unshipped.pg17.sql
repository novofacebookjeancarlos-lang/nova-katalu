-- Synthetic existing merchant orders only. No payment or commercial grant
-- is written by this test. All inventory effects use the sole M09 ledger.
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','authenticated',false);
DO $unshipped$
DECLARE
 shop uuid; actor uuid:='10000000-0000-4000-8000-000000000004';
 selected_variant_id uuid; order_unshipped uuid; order_shipped uuid; rma uuid:=gen_random_uuid();
 operation_id uuid:=gen_random_uuid(); lines jsonb; outcome text; stock_now integer;
BEGIN
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 SELECT v.id INTO selected_variant_id FROM public.variants v
 WHERE v.store_id=shop AND v.stock=1 ORDER BY v.id LIMIT 1;
 IF selected_variant_id IS NULL THEN RAISE EXCEPTION 'FELIPE_UNSHIPPED_STOCK_FIXTURE_MISSING';END IF;
 lines:=jsonb_build_array(jsonb_build_object('variant_id',selected_variant_id,'quantity',1));
 INSERT INTO public.orders(store_id,channel,status,buyer,total_cents,items,request_id)
 VALUES(shop,'online','requested','Cancelado sem envio',1900,
  jsonb_build_array(jsonb_build_object('variant',selected_variant_id,'quantity',1)),gen_random_uuid())
 RETURNING id INTO order_unshipped;
 IF public.commerce_apply_stock_operation(shop,'online',
   'felipe:test-sale:'||order_unshipped::text,'sale',lines,order_unshipped)<>'applied'
 THEN RAISE EXCEPTION 'FELIPE_UNSHIPPED_SALE_FAILED';END IF;
 UPDATE public.orders
 SET status='canceled',payment_status='refunded',fulfillment_status='ready',
  stock_debited_at=clock_timestamp()
 WHERE id=order_unshipped AND store_id=shop;
 outcome:=public.commerce_confirm_unshipped_inventory(shop,actor,order_unshipped,
   operation_id,true,'Produto confirmado no estoque físico após cancelamento');
 IF outcome<>'physical_restock_confirmed'
 THEN RAISE EXCEPTION 'FELIPE_UNSHIPPED_RECEIPT_WRONG';END IF;
 IF public.commerce_confirm_unshipped_inventory(shop,actor,order_unshipped,
  operation_id,true,'Produto confirmado no estoque físico após cancelamento')
  <>'physical_restock_confirmed'
 THEN RAISE EXCEPTION 'FELIPE_UNSHIPPED_RETRY_FAILED';END IF;
 SELECT stock INTO stock_now FROM public.variants WHERE id=selected_variant_id AND store_id=shop;
 IF stock_now<>1 THEN RAISE EXCEPTION 'FELIPE_UNSHIPPED_RESTOCK_NOT_EXACTLY_ONE';END IF;
 BEGIN
  PERFORM public.commerce_confirm_unshipped_inventory(shop,actor,order_unshipped,
   gen_random_uuid(),true,'Tentativa duplicada independente');
  RAISE EXCEPTION 'FELIPE_DUPLICATE_UNSHIPPED_RESTOCK_ACCEPTED';
 EXCEPTION WHEN unique_violation THEN NULL;END;
 INSERT INTO public.storefront_return_cases(id,store_id,order_id,state,inspected_at)
 VALUES(rma,shop,order_unshipped,'inspected',clock_timestamp());
 INSERT INTO public.storefront_return_items(return_id,store_id,order_id,
  variant_id,requested_quantity,received_quantity,restock_approved_quantity,condition)
 VALUES(rma,shop,order_unshipped,selected_variant_id,1,1,1,'resellable');
 BEGIN
  PERFORM public.commerce_apply_stock_operation(shop,'online',
   'felipe:unshipped-rma:'||rma::text,'return',lines,order_unshipped,NULL,rma);
  RAISE EXCEPTION 'FELIPE_DOUBLE_RESTOCK_FROM_RMA';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 SELECT stock INTO stock_now FROM public.variants WHERE id=selected_variant_id AND store_id=shop;
 IF stock_now<>1 THEN RAISE EXCEPTION 'FELIPE_RMA_CHANGED_PHYSICAL_BALANCE';END IF;
 -- A physically shipped order remains blocked until inspected return, even
 -- when finance has fully refunded it. The refund alone never adds stock.
 INSERT INTO public.orders(store_id,channel,status,buyer,total_cents,items,request_id)
 VALUES(shop,'online','requested','Pedido enviado',1900,
  jsonb_build_array(jsonb_build_object('variant',selected_variant_id,'quantity',1)),gen_random_uuid())
 RETURNING id INTO order_shipped;
 IF public.commerce_apply_stock_operation(shop,'online',
   'felipe:shipped-sale:'||order_shipped::text,'sale',lines,order_shipped)<>'applied'
 THEN RAISE EXCEPTION 'FELIPE_SHIPPED_SALE_DENIED';END IF;
 UPDATE public.orders
 SET status='canceled',payment_status='refunded',fulfillment_status='shipped',
  stock_debited_at=clock_timestamp()
 WHERE id=order_shipped AND store_id=shop;
 BEGIN
  PERFORM public.commerce_confirm_unshipped_inventory(shop,actor,order_shipped,
   gen_random_uuid(),true,'Pedido chegou a ser enviado, operação deve falhar');
  RAISE EXCEPTION 'FELIPE_SHIPPED_ORDER_UNSHIPPED_RESTOCKED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 SELECT stock INTO stock_now FROM public.variants WHERE id=selected_variant_id AND store_id=shop;
 IF stock_now<>0 THEN RAISE EXCEPTION 'FELIPE_FINANCIAL_REFUND_CREATED_PHYSICAL_STOCK';END IF;
END $unshipped$;
