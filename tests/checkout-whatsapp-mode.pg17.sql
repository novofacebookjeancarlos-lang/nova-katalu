-- Synthetic-only checkout mode migration validation.
BEGIN;
-- Exact privilege contract for the seven inherited SECURITY DEFINER declarations.
DO $acl$
DECLARE row record; oid_value regprocedure;
BEGIN
 FOR row IN SELECT * FROM (VALUES
 ('public.save_checkout_delivery_mode(uuid,text,text)',false,true,false),
 ('public.public_catalog(text)',true,true,false),
 ('public.public_catalog_window(text,integer,text,text,uuid,uuid[],uuid[])',true,true,false),
 ('public.submit_order(uuid,uuid,text,text,jsonb)',false,false,false),
 ('public.submit_catalog_order_internal(uuid,uuid,text,text,jsonb)',false,false,false),
 ('public.submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb)',false,false,true),
 ('public.start_storefront_checkout(uuid,uuid,text,text,jsonb,uuid)',false,false,true)
 ) AS expected(signature,anon_exec,auth_exec,service_exec) LOOP
  oid_value:=row.signature::regprocedure;
  IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=oid_value AND prosecdef AND proconfig @> ARRAY['search_path=""']) THEN RAISE EXCEPTION 'Unexpected definer/search_path: %',row.signature; END IF;
  IF has_function_privilege('anon',oid_value,'EXECUTE') IS DISTINCT FROM row.anon_exec OR has_function_privilege('authenticated',oid_value,'EXECUTE') IS DISTINCT FROM row.auth_exec OR has_function_privilege('service_role',oid_value,'EXECUTE') IS DISTINCT FROM row.service_exec THEN RAISE EXCEPTION 'Unexpected ACL: %',row.signature; END IF;
 END LOOP;
 RAISE NOTICE 'PASS seven inherited checkout signatures: search_path and role ACL';
END $acl$;
DO $test$
DECLARE actor uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid(); account uuid:=gen_random_uuid(); shop uuid; base uuid; q jsonb; p uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); oid uuid; today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only' THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED'; END IF;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox',account,gen_random_uuid());
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(admin,'whatsapp-mode-admin@example.invalid',now()),(actor,'whatsapp-mode-owner@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 INSERT INTO auth.sessions(id,user_id) VALUES(sid,actor);
 shop:=public.commercial_ensure_minimal_store(actor,'whatsapp-mode-fixture');
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.storefront.base';
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
 PERFORM public.commercial_control_grant(admin,shop,(q->>'quoteId')::uuid,'courtesy',today,today+30,'synthetic checkout mode');
 UPDATE public.stores SET published=jsonb_build_object('layoutId','classico','name','Synthetic shop','whatsapp','62999999999','settings',jsonb_build_object('footer',jsonb_build_object('payments',jsonb_build_array('pix'),'pickup',true,'delivery',true))) WHERE id=shop;
 INSERT INTO public.products(id,store_id,name,price_cents,visible) VALUES(p,shop,'Synthetic product',1000,true);
 INSERT INTO public.variants(id,store_id,product_id,label,stock) VALUES(v,shop,p,'Padrão',5);
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claim.session_id',sid::text,true);
 PERFORM set_config('request.jwt.claim.role','authenticated',true);
 -- A session that belongs to another actor must never authorize editing.
 PERFORM set_config('request.jwt.claim.sub',admin::text,true);
 BEGIN
  PERFORM public.save_checkout_delivery_mode(shop,'whatsapp',NULL);
  RAISE EXCEPTION 'FOREIGN_OWNER_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claim.session_id',gen_random_uuid()::text,true);
 BEGIN
  PERFORM public.save_checkout_delivery_mode(shop,'whatsapp',NULL);
  RAISE EXCEPTION 'FOREIGN_SESSION_ACCEPTED';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.session_id',sid::text,true);
 IF public.save_checkout_delivery_mode(shop,'whatsapp',NULL) IS DISTINCT FROM 'whatsapp' THEN RAISE EXCEPTION 'SAVE_FAILED'; END IF;
 IF (SELECT sales_mode FROM public.stores WHERE id=shop) IS DISTINCT FROM 'storefront' THEN RAISE EXCEPTION 'PLAN_CHANGED'; END IF;
 IF public.public_catalog('whatsapp-mode-fixture')->>'checkout_delivery_mode' IS DISTINCT FROM 'whatsapp' THEN RAISE EXCEPTION 'FULL_PUBLIC_MODE_MISSING'; END IF;
 IF public.public_catalog_window('does-not-exist') IS NOT NULL OR public.public_catalog('does-not-exist') IS NOT NULL THEN RAISE EXCEPTION 'UNKNOWN_SHOP_VISIBLE'; END IF;
 IF public.public_catalog_window('whatsapp-mode-fixture')->>'checkout_delivery_mode' IS DISTINCT FROM 'whatsapp' THEN RAISE EXCEPTION 'PUBLIC_MODE_MISSING'; END IF;
 oid:=public.submit_catalog_order_v2(shop,req,'Synthetic customer','62999999999',jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',1)),jsonb_build_object('payment','pix','fulfillment','pickup','needs_change',false,'address','{}'::jsonb));
 IF NOT EXISTS(SELECT 1 FROM public.orders WHERE id=oid AND store_id=shop AND channel='whatsapp' AND total_cents=1000) THEN RAISE EXCEPTION 'ORDER_NOT_REGISTERED'; END IF;
 IF public.submit_catalog_order_v2(shop,req,'Synthetic customer','62999999999',jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',1)),jsonb_build_object('payment','pix','fulfillment','pickup','needs_change',false,'address','{}'::jsonb)) IS DISTINCT FROM oid THEN RAISE EXCEPTION 'IDEMPOTENCY_FAILED'; END IF;
 IF public.save_checkout_delivery_mode(shop,'payment_only','whatsapp') IS DISTINCT FROM 'payment_only' THEN RAISE EXCEPTION 'SWITCH_BACK_FAILED'; END IF;
 BEGIN
  PERFORM public.submit_catalog_order_v2(shop,gen_random_uuid(),'Synthetic customer','62999999999',jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',1)),jsonb_build_object('payment','pix','fulfillment','pickup','needs_change',false,'address','{}'::jsonb));
  RAISE EXCEPTION 'WRONG_MODE_ACCEPTED';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='WRONG_MODE_ACCEPTED' THEN RAISE; END IF; END;
 IF public.save_checkout_delivery_mode(shop,'payment_and_shipping','payment_only') IS DISTINCT FROM 'payment_and_shipping' THEN RAISE EXCEPTION 'SHIPPING_SWITCH_FAILED'; END IF;
 RAISE NOTICE 'PASS WhatsApp order, public projection, plan preservation, return to online modes';
END $test$;
ROLLBACK;
