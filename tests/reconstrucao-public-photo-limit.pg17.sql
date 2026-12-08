BEGIN;
DO $test$
DECLARE shop uuid; product uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid();
 account uuid:=gen_random_uuid(); op uuid:=gen_random_uuid(); base uuid; q jsonb; rights jsonb; cat jsonb; photos text[]; keys text[]; v uuid:=gen_random_uuid();
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only' THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED';END IF;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox',account,gen_random_uuid());
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'photo-limit-fixture@example.invalid',now()),(admin,'photo-limit-admin@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 shop:=public.commercial_ensure_minimal_store(actor,'public-photo-limit-fixture');
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
 PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,op,q->>'quoteHash');
 PERFORM public.commercial_control_grant(admin,shop,(q->>'quoteId')::uuid,'courtesy',today,today+30,'synthetic photo limit fixture');
 UPDATE public.stores SET published=public.normalize_storefront_theme(draft,'catalog') WHERE id=shop;
 SELECT array_agg('vitrina-media/'||shop::text||'/product/'||gen_random_uuid()::text||'.webp' ORDER BY i) INTO keys FROM generate_series(1,8) i;
 SELECT array_agg('https://app.kataluu.com.br/api/media?key='||key ORDER BY pos) INTO photos FROM unnest(keys) WITH ORDINALITY k(key,pos);
 -- Simulate pre-existing excess in the isolated transaction. Deferred write
 -- checks remain intact; this fixture rolls back, never persists invalid inserts.
 INSERT INTO public.products(id,store_id,name,description,price_cents,photos,visible)
 VALUES(product,shop,'Fixture photos','',1000,ARRAY[photos[1],photos[1],photos[2],photos[3],photos[4],photos[5],photos[6],photos[7]],true);
 INSERT INTO public.variants(id,store_id,product_id,label,stock,photo) VALUES(v,shop,product,'Variant',0,photos[8]);
 rights:=commercial_private.rights(shop);
 IF (rights->'limits'->>'photos_per_product')::int IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'FIXTURE_RIGHTS';END IF;
 cat:=public.public_catalog('public-photo-limit-fixture');
 IF cat#>'{products,0,photos}' IS DISTINCT FROM to_jsonb(photos[1:5]) OR cat#>'{products,0,variants,0,photo}' IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'PUBLIC_PHOTO_LIMIT_INVALID %',cat;END IF;
 IF NOT public.public_media_reference_allowed(shop,keys[1]) OR public.public_media_reference_allowed(shop,keys[6])
 OR public.public_media_reference_allowed(shop,keys[8]) OR public.public_media_reference_allowed(gen_random_uuid(),keys[1])
 THEN RAISE EXCEPTION 'PUBLIC_MEDIA_LIMIT_INVALID';END IF;
 IF commercial_private.public_product_photo_urls(shop,product,10) IS DISTINCT FROM photos
 OR commercial_private.public_product_photo_urls(shop,product,0) IS DISTINCT FROM '{}'::text[]
 OR commercial_private.public_product_photo_urls(gen_random_uuid(),product,10) IS DISTINCT FROM '{}'::text[]
 THEN RAISE EXCEPTION 'PUBLIC_PHOTO_EXPANSION_INVALID';END IF;
 IF (SELECT cardinality(p.photos) FROM public.products p WHERE p.id=product)<>8
 OR (SELECT photo FROM public.variants WHERE id=v) IS DISTINCT FROM photos[8]
 THEN RAISE EXCEPTION 'PRIVATE_PHOTOS_LOST';END IF;
 IF has_function_privilege('anon','commercial_private.public_product_photo_urls(uuid,uuid,integer)','EXECUTE')
 OR has_function_privilege('authenticated','commercial_private.public_product_photo_urls(uuid,uuid,integer)','EXECUTE')
 OR has_function_privilege('anon','public.public_media_reference_allowed(uuid,text)','EXECUTE')
 OR NOT has_function_privilege('anon','public.public_catalog(text)','EXECUTE')
 THEN RAISE EXCEPTION 'PUBLIC_PHOTO_ACL';END IF;
 RAISE NOTICE 'PASS public photo limit, duplicate URLs, variant, direct media denial, private retention, expansion projection and ACL';
END $test$;
ROLLBACK;
