-- FELIPE / EVA REVIEW ONLY: PostgreSQL 17, NOT APPLIED TO OFFICIAL DATABASE.
-- Physically separate private R2 bucket: R2_TEMP_BUCKET_NAME != R2_BUCKET_NAME.
-- Cron every 5 minutes via Nitro scheduled handler. Expiry 1 hour, protected
-- by operation lease. This registry does NOT store images in Supabase.
-- One importer operation can upload up to 800 image entries (ZIP technical cap).
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE TABLE public.media_temp_uploads(
 store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE RESTRICT,
 object_key text NOT NULL CHECK(object_key ~
   '^vitrina-import/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp|avif)$'),
 operation_id uuid NOT NULL,
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 content_type text NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp','image/avif')),
 object_bytes integer NOT NULL CHECK(object_bytes BETWEEN 1 AND 5242880),
 state text NOT NULL DEFAULT 'staged'
   CHECK(state IN ('staged','promoting','promoted','cancelled','failed','deleting','deleted')),
 public_key text,
 lease_token uuid,
 lease_until timestamptz NOT NULL DEFAULT clock_timestamp()+interval '15 minutes',
 expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '1 hour',
 cleanup_requested boolean NOT NULL DEFAULT false,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 100),
 last_error text CHECK(last_error IS NULL OR length(last_error)<=50),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 deleted_at timestamptz,
 PRIMARY KEY(store_id,object_key),
 CHECK(public_key IS NULL OR public_key ~
   '^vitrina-media/[0-9a-f-]{36}/product/[0-9a-f-]{36}[.](jpg|png|webp|avif)$'),
 CHECK(expires_at>created_at)
);
CREATE INDEX media_temp_due ON public.media_temp_uploads(lease_until,expires_at)
 WHERE state IN ('staged','promoting','promoted','failed','cancelled');
ALTER TABLE public.media_temp_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.media_temp_uploads FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.media_temp_uploads TO service_role;

CREATE TABLE public.media_temp_audit(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 store_id uuid NOT NULL,
 object_key text NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('reserved','promoted','cancelled','claimed','deleted','retry')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.media_temp_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.media_temp_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.media_temp_audit TO service_role;

CREATE FUNCTION public.media_temp_reserve(
 shop uuid,operation_id uuid,object_key text,bytes integer,sha256 text,mime text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE accepted boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT public.owns_store(shop)
  OR (public.commercial_operational_access(shop,'catalog.import')->>'allowed')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'MEDIA_TEMP_ACCESS_DENIED' USING errcode='42501';END IF;
 IF operation_id IS NULL OR sha256 IS NULL OR sha256 !~ '^[a-f0-9]{64}$'
 OR bytes IS NULL OR bytes NOT BETWEEN 1 AND 5242880
 OR mime NOT IN ('image/jpeg','image/png','image/webp','image/avif')
 OR object_key IS NULL OR object_key !~
 ('^vitrina-import/'||shop::text||'/'||operation_id::text||'/[0-9a-f-]{36}[.](jpg|png|webp|avif)$')
 THEN RAISE EXCEPTION 'MEDIA_TEMP_INPUT_INVALID' USING errcode='22023';END IF;
 PERFORM 1 FROM public.stores WHERE id=shop FOR UPDATE;
 -- A replay remains idempotent even after the same operation reaches 800 files.
 IF EXISTS (SELECT 1 FROM public.media_temp_uploads AS t
   WHERE t.store_id=shop AND t.object_key=media_temp_reserve.object_key)
 THEN RETURN false;END IF;
 IF (SELECT count(*) FROM public.media_temp_uploads AS t WHERE t.store_id=shop AND t.operation_id=media_temp_reserve.operation_id)>=800
 THEN RAISE EXCEPTION 'MEDIA_TEMP_TOO_MANY_FILES' USING errcode='22023';END IF;
 INSERT INTO public.media_temp_uploads(store_id,operation_id,object_key,object_bytes,sha256,content_type)
 VALUES(shop,operation_id,object_key,bytes,sha256,mime) ON CONFLICT DO NOTHING;
 accepted:=FOUND;
 IF accepted THEN INSERT INTO public.media_temp_audit(store_id,object_key,outcome) VALUES(shop,object_key,'reserved');END IF;
 RETURN accepted;
END $fn$;
REVOKE ALL ON FUNCTION public.media_temp_reserve(uuid,uuid,text,integer,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_reserve(uuid,uuid,text,integer,text,text)
 TO authenticated;

CREATE FUNCTION public.media_temp_claim_promotion(shop uuid,object_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE row public.media_temp_uploads%ROWTYPE; new_token uuid;
 BEGIN
 IF auth.uid() IS NULL OR NOT public.owns_store(shop)
 THEN RAISE EXCEPTION 'MEDIA_TEMP_ACCESS_DENIED' USING errcode='42501';END IF;
 SELECT * INTO row FROM public.media_temp_uploads
 WHERE store_id=shop AND media_temp_uploads.object_key=media_temp_claim_promotion.object_key FOR UPDATE;
 IF NOT FOUND OR row.expires_at<=clock_timestamp()
 THEN RAISE EXCEPTION 'MEDIA_TEMP_EXPIRED' USING errcode='42501';END IF;
 IF row.state='promoted' AND row.public_key IS NOT NULL
 THEN RETURN jsonb_build_object('state','promoted','finalKey',row.public_key);END IF;
 -- A crashed promotion may be reclaimed after the prior lease expires.
 -- A live lease must NEVER be stolen or deleted.
 IF row.state NOT IN ('staged','promoting')
   OR (row.state='promoting' AND row.lease_until>clock_timestamp())
 THEN RAISE EXCEPTION 'MEDIA_TEMP_UNAVAILABLE' USING errcode='42501';END IF;
 IF (public.commercial_operational_access(shop,'catalog.import')->>'allowed')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'MEDIA_TEMP_ACCESS_DENIED' USING errcode='42501';END IF;
 new_token:=gen_random_uuid();
 UPDATE public.media_temp_uploads SET state='promoting',lease_token=new_token,
  lease_until=clock_timestamp()+interval '10 minutes',updated_at=clock_timestamp()
 WHERE store_id=shop AND media_temp_uploads.object_key=row.object_key;
 RETURN jsonb_build_object('state','claimed','lease',new_token,'sha256',row.sha256,
  'contentType',row.content_type,'bytes',row.object_bytes);
END $fn$;
REVOKE ALL ON FUNCTION public.media_temp_claim_promotion(uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_claim_promotion(uuid,text) TO authenticated;

CREATE FUNCTION public.media_temp_finish_promotion(
 shop uuid,object_key text,lease uuid,final_key text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE expected text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.owns_store(shop) OR lease IS NULL
 THEN RAISE EXCEPTION 'MEDIA_TEMP_ACCESS_DENIED' USING errcode='42501';END IF;
 expected:='vitrina-media/'||shop::text||'/product/'||
   substring(object_key FROM '/([0-9a-f-]{36}[.](jpg|png|webp|avif))$');
 IF final_key IS DISTINCT FROM expected OR expected IS NULL
 THEN RAISE EXCEPTION 'MEDIA_TEMP_PUBLIC_KEY_INVALID' USING errcode='22023';END IF;
 UPDATE public.media_temp_uploads
 SET state='promoted',public_key=final_key,cleanup_requested=true,
  lease_until=clock_timestamp(),updated_at=clock_timestamp()
 WHERE store_id=shop AND media_temp_uploads.object_key=media_temp_finish_promotion.object_key
   AND state='promoting' AND lease_token=lease AND lease_until>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'MEDIA_TEMP_LEASE_STALE' USING errcode='42501';END IF;
 INSERT INTO public.media_temp_audit(store_id,object_key,outcome)
 VALUES(shop,object_key,'promoted');
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.media_temp_finish_promotion(uuid,text,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_finish_promotion(uuid,text,uuid,text)
 TO authenticated;

CREATE FUNCTION public.media_temp_cancel(shop uuid,operation_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE n integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.owns_store(shop)
 THEN RAISE EXCEPTION 'MEDIA_TEMP_ACCESS_DENIED' USING errcode='42501';END IF;
 UPDATE public.media_temp_uploads SET state='cancelled',cleanup_requested=true,
  lease_until=CASE WHEN state='promoting' THEN lease_until ELSE clock_timestamp() END,
  updated_at=clock_timestamp()
 WHERE store_id=shop AND media_temp_uploads.operation_id=media_temp_cancel.operation_id
   AND state IN ('staged','promoting','failed');
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $fn$;
REVOKE ALL ON FUNCTION public.media_temp_cancel(uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_cancel(uuid,uuid) TO authenticated;

-- No DELETE of definitive bucket keys is exposed here.
-- A temp key referenced by ANY product/category/variant is NEVER deleted.
CREATE FUNCTION public.media_temp_claim_cleanup(max_batch integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'MEDIA_TEMP_SERVICE_ONLY' USING errcode='42501';END IF;
 IF max_batch IS NULL OR max_batch NOT BETWEEN 1 AND 50 THEN
  RAISE EXCEPTION 'MEDIA_TEMP_CLEANUP_BATCH_INVALID' USING errcode='22023'; END IF;
 WITH due AS(
  SELECT t.store_id,t.object_key FROM public.media_temp_uploads t
  WHERE t.state IN ('staged','promoting','promoted','failed','cancelled')
    AND (t.cleanup_requested OR t.expires_at<=clock_timestamp())
    AND t.lease_until<=clock_timestamp()
    AND t.attempts<100
    AND NOT EXISTS(SELECT 1 FROM public.products p WHERE p.store_id=t.store_id
      AND EXISTS(SELECT 1 FROM unnest(p.photos) url WHERE url LIKE '%'||t.object_key||'%'))
    AND NOT EXISTS(SELECT 1 FROM public.variants v WHERE v.store_id=t.store_id
      AND v.photo LIKE '%'||t.object_key||'%')
    AND NOT EXISTS(SELECT 1 FROM public.categories c WHERE c.store_id=t.store_id
      AND c.photo LIKE '%'||t.object_key||'%')
  ORDER BY t.expires_at,t.object_key
  LIMIT max_batch FOR UPDATE OF t SKIP LOCKED
 ),claimed AS(
  UPDATE public.media_temp_uploads t SET state='deleting',
   lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '5 minutes',
   attempts=t.attempts+1,updated_at=clock_timestamp()
  FROM due WHERE t.store_id=due.store_id AND t.object_key=due.object_key
  RETURNING t.store_id,t.object_key,t.lease_token
 ) SELECT coalesce(jsonb_agg(jsonb_build_object(
   'storeId',store_id,'key',object_key,'lease',lease_token)),'[]'::jsonb)
 INTO result FROM claimed;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.media_temp_claim_cleanup(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_claim_cleanup(integer) TO service_role;

CREATE FUNCTION public.media_temp_finish_cleanup(shop uuid,object_key text,lease uuid,ok boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'MEDIA_TEMP_SERVICE_ONLY' USING errcode='42501';END IF;
 IF ok IS DISTINCT FROM true AND ok IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'MEDIA_TEMP_CLEANUP_INVALID' USING errcode='22023';END IF;
 UPDATE public.media_temp_uploads SET
  state=CASE WHEN ok THEN 'deleted' ELSE 'failed' END,
  deleted_at=CASE WHEN ok THEN clock_timestamp() ELSE NULL END,
  lease_until=clock_timestamp()+CASE WHEN ok THEN interval '0 seconds' ELSE interval '5 minutes' END,
  last_error=CASE WHEN ok THEN NULL ELSE 'R2_TEMP_DELETE_FAILED' END,
  updated_at=clock_timestamp()
 WHERE store_id=shop AND media_temp_uploads.object_key=media_temp_finish_cleanup.object_key
   AND state='deleting' AND lease_token=lease;
 IF NOT FOUND THEN RAISE EXCEPTION 'MEDIA_TEMP_CLEANUP_LEASE_STALE' USING errcode='42501';END IF;
 INSERT INTO public.media_temp_audit(store_id,object_key,outcome)
 VALUES(shop,object_key,CASE WHEN ok THEN 'deleted' ELSE 'retry' END);
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.media_temp_finish_cleanup(uuid,text,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_finish_cleanup(uuid,text,uuid,boolean)
 TO service_role;
COMMIT;
