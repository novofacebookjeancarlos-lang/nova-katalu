-- Synthetic media registry only. No R2 network; DELETE is mocked by the
-- lease completion RPC after verifying the exact pending key. PostgreSQL 17.
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
SELECT set_config('request.jwt.claim.role','authenticated',false);

DO $media$
DECLARE
 shop uuid; op uuid:='c0000000-0000-4000-8000-000000000001';
 key text; otherkey text; claim jsonb; count_rows integer;
BEGIN
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 key:='vitrina-import/'||shop::text||'/'||op::text||'/c0000000-0000-4000-8000-000000000002.webp';
 otherkey:='vitrina-import/'||shop::text||'/'||op::text||'/c0000000-0000-4000-8000-000000000003.webp';
 IF NOT public.media_temp_reserve(shop,op,key,2048,repeat('a',64),'image/webp')
 THEN RAISE EXCEPTION 'MEDIA_TEMP_RESERVE_FALSE';END IF;
 IF public.media_temp_reserve(shop,op,key,2048,repeat('a',64),'image/webp')
 THEN RAISE EXCEPTION 'MEDIA_TEMP_RESERVE_DUPLICATED';END IF;
 claim:=public.media_temp_claim_promotion(shop,key);
 IF claim->>'state'<>'claimed' OR claim->>'sha256'<>repeat('a',64)
 THEN RAISE EXCEPTION 'MEDIA_TEMP_CLAIM_WRONG';END IF;
 BEGIN
  PERFORM public.media_temp_claim_promotion(shop,key);
  RAISE EXCEPTION 'MEDIA_TEMP_DOUBLE_LEASE';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF NOT public.media_temp_finish_promotion(shop,key,(claim->>'lease')::uuid,
  'vitrina-media/'||shop::text||'/product/c0000000-0000-4000-8000-000000000002.webp')
 THEN RAISE EXCEPTION 'MEDIA_TEMP_PROMOTION_FAILED';END IF;
 IF (public.media_temp_claim_promotion(shop,key)->>'state')<>'promoted'
 THEN RAISE EXCEPTION 'MEDIA_TEMP_PROMOTE_RETRY_BROKEN';END IF;
 IF NOT public.media_temp_reserve(shop,op,otherkey,2048,repeat('b',64),'image/webp')
 THEN RAISE EXCEPTION 'MEDIA_TEMP_OTHER_RESERVE_FALSE';END IF;
 -- An authenticated tenant cannot reserve, promote or cancel another tenant's media.
 BEGIN
  PERFORM public.media_temp_reserve(
   (SELECT id FROM public.stores WHERE slug='eva-b'),op,key,2048,repeat('a',64),'image/webp');
  RAISE EXCEPTION 'MEDIA_TEMP_CROSS_TENANT_RESERVE';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
  PERFORM public.media_temp_claim_promotion(
   (SELECT id FROM public.stores WHERE slug='eva-b'),key);
  RAISE EXCEPTION 'MEDIA_TEMP_CROSS_TENANT_CLAIM';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
  PERFORM public.media_temp_cancel(
   (SELECT id FROM public.stores WHERE slug='eva-b'),op);
  RAISE EXCEPTION 'MEDIA_TEMP_CROSS_TENANT_CANCEL';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 -- Synthetic database-only boundary check. Roll back all inserted quota-fill
 -- rows in a nested subtransaction: real staged/promoted fixtures are untouched.
 BEGIN
  INSERT INTO public.media_temp_uploads(
   store_id,operation_id,object_key,object_bytes,sha256,content_type)
  SELECT shop,op,'vitrina-import/'||shop::text||'/'||op::text||'/'||
   gen_random_uuid()::text||'.webp',2048,repeat('c',64),'image/webp'
  FROM generate_series(1,798);
  IF public.media_temp_reserve(shop,op,key,2048,repeat('a',64),'image/webp')
  THEN RAISE EXCEPTION 'MEDIA_TEMP_CAP_REPLAY_DUPLICATED';END IF;
  -- 800 is no longer the limit: valid 1,060-photo ZIPs must be accepted.
  IF NOT public.media_temp_reserve(shop,op,
   'vitrina-import/'||shop::text||'/'||op::text||
   '/c0000000-0000-4000-8000-000000000005.webp',
   2048,repeat('a',64),'image/webp')
  THEN RAISE EXCEPTION 'MEDIA_TEMP_801_REJECTED';END IF;
  -- Existing 2 + 798 + new 801st + 5,399 = 6,200 entries.
  INSERT INTO public.media_temp_uploads(
   store_id,operation_id,object_key,object_bytes,sha256,content_type)
  SELECT shop,op,'vitrina-import/'||shop::text||'/'||op::text||'/'||
   gen_random_uuid()::text||'.webp',2048,repeat('c',64),'image/webp'
  FROM generate_series(1,5399);
  BEGIN
   PERFORM public.media_temp_reserve(shop,op,
    'vitrina-import/'||shop::text||'/'||op::text||
    '/c0000000-0000-4000-8000-000000000006.webp',
    2048,repeat('a',64),'image/webp');
   RAISE EXCEPTION 'MEDIA_TEMP_CAP_NOT_ENFORCED';
  EXCEPTION WHEN invalid_parameter_value THEN
   IF SQLERRM<>'MEDIA_TEMP_TOO_MANY_FILES' THEN RAISE;END IF;
  END;
  RAISE EXCEPTION 'MEDIA_TEMP_CAP_TEST_ROLLBACK';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'MEDIA_TEMP_CAP_TEST_ROLLBACK' THEN RAISE;END IF;
 END;
 -- A retained live lease and missing expiry keep this staged object protected.
 SELECT count(*) INTO count_rows FROM public.media_temp_uploads
 WHERE store_id=shop AND state='staged';
 IF count_rows<>1 THEN RAISE EXCEPTION 'MEDIA_TEMP_STAGE_STATE_WRONG';END IF;
END $media$;
SELECT set_config('request.jwt.claim.role','service_role',false);
DO $gc$
DECLARE shop uuid; result jsonb; row jsonb; count_rows integer;
 key text;
BEGIN
 SELECT id INTO shop FROM public.stores WHERE slug='nova-rebuild';
 result:=public.media_temp_claim_cleanup(50);
 IF jsonb_array_length(result)<>1 OR result->0->>'key' IS NULL
 THEN RAISE EXCEPTION 'MEDIA_TEMP_GC_CLAIM_FAILED %',result;END IF;
 row:=result->0;key:=row->>'key';
 IF right(key,5)<>'.webp' THEN RAISE EXCEPTION 'MEDIA_TEMP_GC_WRONG_KEY';END IF;
 BEGIN
  PERFORM public.media_temp_finish_cleanup(shop,key,
    'c0000000-0000-4000-8000-000000000004',true);
  RAISE EXCEPTION 'MEDIA_TEMP_WRONG_LEASE_CONFIRMED';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF NOT public.media_temp_finish_cleanup(shop,key,(row->>'lease')::uuid,true)
 THEN RAISE EXCEPTION 'MEDIA_TEMP_GC_UNCONFIRMED';END IF;
 IF (SELECT state FROM public.media_temp_uploads WHERE store_id=shop AND object_key=key)<>'deleted'
 THEN RAISE EXCEPTION 'MEDIA_TEMP_GC_NOT_AUDITED';END IF;
 IF jsonb_array_length(public.media_temp_claim_cleanup(50))<>0
 THEN RAISE EXCEPTION 'MEDIA_TEMP_GC_DUPLICATE_CLAIM';END IF;
 -- Force an expired, inactive lease; the cron must claim it.
 UPDATE public.media_temp_uploads SET created_at=clock_timestamp()-interval '2 hours',
  expires_at=clock_timestamp()-interval '1 hour',
  lease_until=clock_timestamp()-interval '1 second'
 WHERE store_id=shop AND state='staged';
 result:=public.media_temp_claim_cleanup(50);
 IF jsonb_array_length(result)<>1
 THEN RAISE EXCEPTION 'MEDIA_TEMP_EXPIRED_NOT_CLAIMED'; END IF;
 row:=result->0;
 PERFORM public.media_temp_finish_cleanup(shop,row->>'key',(row->>'lease')::uuid,true);
 IF (SELECT count(*) FROM public.media_temp_audit WHERE store_id=shop AND outcome='deleted')<>2
 THEN RAISE EXCEPTION 'MEDIA_TEMP_AUDIT_MISSING';END IF;
END $gc$;
