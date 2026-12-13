-- Discard only metadata for temp R2 objects already physically deleted.
-- ZIP bytes are never uploaded to Supabase. Keep the audit trail and catalog
-- digests; keep 24h of tombstones for retries after promotion.
CREATE OR REPLACE FUNCTION public.media_temp_purge_deleted(max_batch integer DEFAULT 100)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE deleted_count integer;
BEGIN
 IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'MEDIA_TEMP_SERVICE_ONLY' USING errcode='42501'; END IF;
 IF max_batch IS NULL OR max_batch NOT BETWEEN 1 AND 100
 THEN RAISE EXCEPTION 'MEDIA_TEMP_CLEANUP_BATCH_INVALID' USING errcode='22023'; END IF;

 WITH due AS (
  SELECT store_id,object_key
  FROM public.media_temp_uploads
  WHERE state='deleted'
    AND deleted_at < clock_timestamp()-interval '24 hours'
  ORDER BY deleted_at,object_key
  LIMIT max_batch
  FOR UPDATE SKIP LOCKED
 ), purged AS (
  DELETE FROM public.media_temp_uploads t
  USING due d
  WHERE t.store_id=d.store_id AND t.object_key=d.object_key
    AND t.state='deleted'
  RETURNING t.store_id
 )
 SELECT count(*)::integer INTO deleted_count FROM purged;
 RETURN deleted_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.media_temp_purge_deleted(integer)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_purge_deleted(integer) TO service_role;
