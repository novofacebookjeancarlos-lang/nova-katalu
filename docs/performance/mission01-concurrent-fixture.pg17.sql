BEGIN;
DO $setup$
DECLARE actor uuid; admin uuid:=gen_random_uuid(); account uuid:=gen_random_uuid(); shop uuid; base uuid; q jsonb; i int;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT id FROM eva_isolated.marker) IS DISTINCT FROM 'synthetic-only' THEN RAISE EXCEPTION 'ISOLATED_DATABASE_REQUIRED';END IF;
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 INSERT INTO billing_private.accounts(environment,account_id,wallet_id) VALUES('sandbox',account,gen_random_uuid());
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(admin,'mission01-concurrent-admin@example.invalid',now());
 INSERT INTO public.platform_admins(user_id) VALUES(admin);
 SELECT current_offer_id INTO STRICT base FROM commercial_private.offer_availability WHERE service_code='plan.catalog.base';
 FOR i IN 1..2 LOOP
  actor:=gen_random_uuid();
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES(actor,'mission01-concurrent-'||i||'@example.invalid',now());
  shop:=public.commercial_ensure_minimal_store(actor,'mission01-concurrent-fixture-'||i);
  q:=public.commercial_quote_bundle(shop,actor,'sandbox',account::text,jsonb_build_array(jsonb_build_object('offerId',base,'quantity',1)));
  PERFORM public.commercial_accept_bundle(shop,actor,'sandbox',account::text,(q->>'quoteId')::uuid,gen_random_uuid(),q->>'quoteHash');
  PERFORM public.commercial_control_grant(admin,shop,(q->>'quoteId')::uuid,'courtesy',today,today+30,'mission01 synthetic media fixture');
 END LOOP;
END $setup$;

CREATE SCHEMA mission01_fixture;
CREATE TABLE mission01_fixture.params(shop uuid,actor uuid,product uuid,key text);
INSERT INTO mission01_fixture.params SELECT id,owner_id,gen_random_uuid(),
 'vitrina-media/'||id||'/product/'||gen_random_uuid()||'.webp'
 FROM public.stores WHERE slug='mission01-concurrent-fixture-1';
UPDATE public.stores SET published=jsonb_build_object('layoutId','classico','name','Concurrent fixture')
 WHERE id=(SELECT shop FROM mission01_fixture.params);
INSERT INTO public.products(id,store_id,name,price_cents,photos,visible)
 SELECT product,shop,'Existing synthetic media',1000,ARRAY['https://img.kataluu.com.br/'||key],true FROM mission01_fixture.params;
INSERT INTO public.variants(id,store_id,product_id,label,stock) SELECT gen_random_uuid(),shop,product,'Padrão',0 FROM mission01_fixture.params;
COMMIT;
