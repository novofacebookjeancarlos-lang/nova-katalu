DO $$
DECLARE s1 uuid:='00000000-0000-0000-0000-000000000001';
 s2 uuid:='00000000-0000-0000-0000-000000000002';
 v1 uuid:='00000000-0000-0000-0000-000000000011';
 v2 uuid:='00000000-0000-0000-0000-000000000022';
 c text; role_name text; tbl text;
BEGIN
 IF (SELECT count(*) FROM public.commerce_channels WHERE code IN ('mercado_livre','shopee','tiktok_shop'))<>3 THEN RAISE EXCEPTION 'channels missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.commerce_connections WHERE store_id=s1 AND provider='mercadopago' AND encrypted_access='fixture-only') THEN RAISE EXCEPTION 'existing connection lost'; END IF;
 FOREACH c IN ARRAY ARRAY['mercado_livre','shopee','tiktok_shop'] LOOP
  INSERT INTO public.commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,expires_at,provider_user_id)
   VALUES(s1,c,'fixture-only','fixture-only',now(),'seller-fixture');
  INSERT INTO public.commerce_oauth_attempts(state_hash,nonce_hash,store_id,provider,expires_at)
   VALUES(encode(sha256(convert_to(c,'UTF8')),'hex'),repeat('a',64),s1,c,now());
 END LOOP;
 BEGIN
  INSERT INTO public.commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,expires_at)
   VALUES(s1,'unknown','fixture-only','fixture-only',now());
  RAISE EXCEPTION 'unknown provider accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.commerce_oauth_attempts(state_hash,nonce_hash,store_id,provider,expires_at)
   VALUES(repeat('b',64),repeat('a',64),s1,'unknown',now());
  RAISE EXCEPTION 'unknown OAuth provider accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,expires_at,provider_user_id)
   VALUES(s2,'mercado_livre','fixture-only','fixture-only',now(),'seller-fixture');
  RAISE EXCEPTION 'seller bound to two tenants';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO public.marketplace_listings(store_id,channel,channel_account_id,variant_id,external_listing_id)
  VALUES(s1,'mercado_livre','seller-fixture',v1,'item-1');
 INSERT INTO public.marketplace_listings(store_id,channel,channel_account_id,variant_id,external_listing_id,external_variant_id)
  VALUES(s1,'mercado_livre','seller-fixture',v1,'item-1','variant-2');
 BEGIN
  INSERT INTO public.marketplace_listings(store_id,channel,channel_account_id,variant_id,external_listing_id)
   VALUES(s1,'mercado_livre','seller-fixture',v2,'bad');
  RAISE EXCEPTION 'foreign tenant variant accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.marketplace_listings(store_id,channel,channel_account_id,variant_id,external_listing_id)
   VALUES(s1,'mercado_livre','seller-fixture',v1,'item-1');
  RAISE EXCEPTION 'duplicate listing accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO public.marketplace_jobs(store_id,channel,channel_account_id,kind,job_key,resource_key)
  VALUES(s1,'mercado_livre','seller-fixture','webhook','event-1','order-1');
 BEGIN
  INSERT INTO public.marketplace_jobs(store_id,channel,channel_account_id,kind,job_key,resource_key)
   VALUES(s1,'mercado_livre','seller-fixture','webhook','event-1','order-1');
  RAISE EXCEPTION 'duplicate event accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  UPDATE public.marketplace_jobs SET state='processing' WHERE job_key='event-1';
  RAISE EXCEPTION 'unfenced lease accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 UPDATE public.marketplace_jobs SET state='processing',attempts=1,lease_id=gen_random_uuid(),lease_until=now()+interval '1 minute' WHERE job_key='event-1';
 UPDATE public.marketplace_jobs SET state='done',lease_id=NULL,lease_until=NULL,finished_at=now() WHERE job_key='event-1';
 FOREACH tbl IN ARRAY ARRAY['marketplace_listings','marketplace_jobs'] LOOP
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=('public.'||tbl)::regclass) THEN RAISE EXCEPTION 'RLS absent'; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF has_table_privilege(role_name,'public.'||tbl,'SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'client ACL leaked'; END IF;
  END LOOP;
  IF NOT has_table_privilege('service_role','public.'||tbl,'SELECT') OR NOT has_table_privilege('service_role','public.'||tbl,'INSERT') OR NOT has_table_privilege('service_role','public.'||tbl,'UPDATE') OR has_table_privilege('service_role','public.'||tbl,'DELETE') THEN RAISE EXCEPTION 'wrong backend ACL'; END IF;
 END LOOP;
 IF has_column_privilege('service_role','public.commerce_channels','marketplace_sandbox_retry_at','UPDATE') THEN RAISE EXCEPTION 'registry write granted prematurely'; END IF;
 DELETE FROM public.commerce_connections WHERE store_id=s1 AND provider='mercado_livre';
 IF NOT EXISTS(SELECT 1 FROM public.marketplace_listings WHERE store_id=s1 AND external_listing_id='item-1') THEN RAISE EXCEPTION 'disconnect removed mapping'; END IF;
END $$;
SELECT 'M1 fixture constraints, dedup, tenant FK, ACL, lease shape and legacy preservation PASS';
