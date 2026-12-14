-- Run only in isolated PG17, against a synthetic active/publishable account.
-- The account fixture is rolled back; no production SQL is authorized.
BEGIN;
DO $test$
DECLARE shop uuid; other uuid; p uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); keys text[]; urls text[]; cap int; k text;
BEGIN
 SELECT id INTO shop FROM public.stores WHERE (commercial_private.rights(id)->>'allowed')::boolean LIMIT 1;
 SELECT id INTO other FROM public.stores WHERE id<>shop LIMIT 1;
 IF shop IS NULL OR other IS NULL THEN RAISE EXCEPTION 'fixture missing';END IF;
 cap:=(commercial_private.rights(shop)->'limits'->>'photos_per_product')::int;
 IF cap<2 OR cap>30 THEN RAISE EXCEPTION 'fixture cap invalid';END IF;
 SELECT array_agg('vitrina-media/'||shop||'/product/'||gen_random_uuid()||'.webp' ORDER BY n) INTO keys FROM generate_series(1,cap+12) n;
 SELECT array_agg('https://app.kataluu.com.br/api/media?key='||replace(key,'/','%2F') ORDER BY pos) INTO urls FROM unnest(keys) WITH ORDINALITY t(key,pos);
 UPDATE public.stores SET published=jsonb_build_object('layoutId','vitrine2','logo',urls[cap+2],
  'settingsByLayout',jsonb_build_object('vitrine2',jsonb_build_object('desktopBanners',jsonb_build_array(urls[cap+3]),'mobileBanners',jsonb_build_array(urls[cap+4]),'heroDesktop',urls[cap+5],'heroMobile',urls[cap+6],'middleDesktop',urls[cap+7],'bottomMobile',urls[cap+8]),'classico',jsonb_build_object('middleBanner',urls[cap+9]))),
  draft=jsonb_build_object('logo',urls[cap+10]) WHERE id=shop;
 INSERT INTO public.categories(id,store_id,name,photo) VALUES(c,shop,'Media test category',urls[cap+11]);
 INSERT INTO public.products(id,store_id,category_id,name,price_cents,photos,visible)
 VALUES(p,shop,c,'Media test fixture',1000,urls[1:cap],true);
 INSERT INTO public.variants(id,store_id,product_id,label,stock,photo) VALUES(v,shop,p,'Padrão',0,'https://img.kataluu.com.br/'||keys[cap+1]);
 FOREACH k IN ARRAY keys LOOP
  IF public.public_media_reference_allowed(shop,k) IS DISTINCT FROM public.public_media_reference_allowed_indexed(shop,k) THEN RAISE EXCEPTION 'PARITY %',k;END IF;
 END LOOP;
 IF NOT public.public_media_reference_allowed_indexed(shop,keys[1])
 OR public.public_media_reference_allowed_indexed(shop,keys[cap+1])
 OR public.public_media_reference_allowed_indexed(shop,keys[cap+10])
 OR public.public_media_reference_allowed_indexed(shop,keys[cap+9])
 OR NOT public.public_media_reference_allowed_indexed(shop,keys[cap+11])
 OR public.public_media_reference_allowed_indexed(other,keys[1])
 OR public.public_media_reference_allowed_indexed(shop,'vitrina-import/private')
 THEN RAISE EXCEPTION 'access invariant'; END IF;
 UPDATE public.products SET photos=urls[2:cap] WHERE id=p;
 IF public.public_media_reference_allowed_indexed(shop,keys[1]) OR NOT public.public_media_reference_allowed_indexed(shop,keys[cap+1]) THEN RAISE EXCEPTION 'photo replacement/cap'; END IF;
 UPDATE public.products SET visible=false WHERE id=p;
 IF public.public_media_reference_allowed_indexed(shop,keys[2]) OR public.public_media_reference_allowed_indexed(shop,keys[cap+11]) THEN RAISE EXCEPTION 'hidden/category'; END IF;
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='products' AND column_name='archived_at') THEN
  EXECUTE 'UPDATE public.products SET archived_at=now() WHERE id=$1' USING p;
  IF public.public_media_reference_allowed_indexed(shop,keys[cap+1]) THEN RAISE EXCEPTION 'archive'; END IF;
  EXECUTE 'UPDATE public.products SET archived_at=null,visible=true WHERE id=$1' USING p;
 ELSE
  UPDATE public.products SET visible=true WHERE id=p;
  RAISE NOTICE 'ARCHIVE NOT TESTED: sandbox missing archived_at';
 END IF;
 UPDATE public.stores SET published=jsonb_build_object('layoutId','classico','logo',urls[cap+2],'settingsByLayout',jsonb_build_object('classico',jsonb_build_object('middleBanner',urls[cap+9]))) WHERE id=shop;
 IF public.public_media_reference_allowed_indexed(shop,keys[cap+5]) OR public.public_media_reference_allowed_indexed(shop,keys[cap+9]) IS DISTINCT FROM public.public_media_reference_allowed(shop,keys[cap+9]) THEN RAISE EXCEPTION 'layout switch'; END IF;
 IF (SELECT published#>>'{settingsByLayout,classico,middleBanner}' FROM public.stores WHERE id=shop)=urls[cap+9]
 AND NOT public.public_media_reference_allowed_indexed(shop,keys[cap+9]) THEN RAISE EXCEPTION 'classico middle banner'; END IF;
 UPDATE public.stores SET suspended_at=now() WHERE id=shop;
 IF public.public_media_reference_allowed_indexed(shop,keys[2]) OR public.public_media_reference_allowed_indexed(shop,keys[cap+2]) THEN RAISE EXCEPTION 'suspension'; END IF;
 UPDATE public.stores SET suspended_at=null WHERE id=shop;
 DELETE FROM public.products WHERE id=p;
 IF public.public_media_reference_allowed_indexed(shop,keys[2]) OR public.public_media_reference_allowed_indexed(shop,keys[cap+11]) THEN RAISE EXCEPTION 'delete'; END IF;
 UPDATE public.stores SET published=null WHERE id=shop;
 IF public.public_media_reference_allowed_indexed(shop,keys[cap+2]) THEN RAISE EXCEPTION 'unpublished';END IF;
 IF has_function_privilege('anon','public.public_media_reference_allowed_indexed(uuid,text)','EXECUTE') OR has_function_privilege('authenticated','public.public_media_reference_allowed_indexed(uuid,text)','EXECUTE') OR NOT has_function_privilege('service_role','public.public_media_reference_allowed_indexed(uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'ACL';END IF;
END $test$;
SELECT 'PASS parity, reference replacement, cap, category, layout, suspension, deletion, unpublished, ACL' AS test;
ROLLBACK;
