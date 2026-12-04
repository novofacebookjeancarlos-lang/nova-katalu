-- Uses the already paid and verified journey store, not artificial financial rights.
BEGIN;
UPDATE public.stores SET published=jsonb_build_object('name','Media fixture','logo','https://example.invalid/api/media?key=vitrina-media%2F94000000-0000-4000-8000-000000000001%2Flogo%2F94000000-0000-4000-8000-000000000012.webp'),onboarding_step=7 WHERE id='94000000-0000-4000-8000-000000000001';
UPDATE public.products SET photos=ARRAY['https://example.invalid/api/media?key=vitrina-media%2F94000000-0000-4000-8000-000000000001%2Fproduct%2F94000000-0000-4000-8000-000000000013.webp'],visible=true WHERE store_id='94000000-0000-4000-8000-000000000001';
DO $$
DECLARE catalog jsonb; shop uuid:='94000000-0000-4000-8000-000000000001';
BEGIN
 SELECT public.public_catalog('eva-journey') INTO catalog;
 IF public.shop_available(shop) IS DISTINCT FROM true OR public.store_access_allowed(shop) IS DISTINCT FROM true
 OR catalog IS NULL OR catalog->>'id' IS DISTINCT FROM shop::text
 OR strpos(catalog::text,'94000000-0000-4000-8000-000000000013.webp')=0
 OR strpos(catalog::text,'94000000-0000-4000-8000-000000000012.webp')=0
 THEN RAISE EXCEPTION 'paid public media parity failed'; END IF;
END $$;
UPDATE public.products SET visible=false WHERE store_id='94000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF strpos(coalesce(public.public_catalog('eva-journey')::text,''),'94000000-0000-4000-8000-000000000013.webp')<>0
 THEN RAISE EXCEPTION 'hidden product exposed'; END IF;
END $$;
UPDATE public.stores SET suspended_at=now() WHERE id='94000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF public.shop_available('94000000-0000-4000-8000-000000000001') IS TRUE
 OR public.public_catalog('eva-journey') IS NOT NULL THEN RAISE EXCEPTION 'suspended storefront exposed'; END IF;
END $$;
ROLLBACK;
