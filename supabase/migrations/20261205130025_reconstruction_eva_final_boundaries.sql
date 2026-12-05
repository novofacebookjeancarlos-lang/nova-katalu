-- Eva final security review: conservative base-only trial, expired cleanup lease recovery, live Control authorization.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.commercial_start_trial(
 p_store uuid,p_actor uuid,p_operation uuid,p_consent boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o commercial_private.operations%ROWTYPE;
 q commercial_private.quotes%ROWTYPE;
 trial_row commercial_private.grants%ROWTYPE;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF p_consent IS DISTINCT FROM true OR p_operation IS NULL OR
  NOT commercial_private.owner_verified(p_store,p_actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_NOT_ELIGIBLE' USING errcode='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO o FROM commercial_private.operations
 WHERE id=p_operation AND store_id=p_store AND actor_id=p_actor
  AND operation_kind='initial' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_INITIAL_ONLY';END IF;
 SELECT * INTO q FROM commercial_private.quotes WHERE id=o.quote_id
  AND store_id=p_store AND actor_id=p_actor AND change_kind='initial';
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_QUOTE_INVALID';END IF;
 -- The launch courtesy covers one base only. Never turn an initial basket
 -- containing paid expansions/addons into a free entitlement.
 IF (SELECT count(*) FROM commercial_private.quote_items qi
     JOIN commercial_private.offer_definitions d ON d.code=qi.offer_code
     WHERE qi.quote_id=q.id AND d.kind='base' AND qi.quantity=1)<>1
    OR EXISTS(SELECT 1 FROM commercial_private.quote_items qi
     JOIN commercial_private.offer_definitions d ON d.code=qi.offer_code
     WHERE qi.quote_id=q.id AND d.kind<>'base')
 THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_BASE_ONLY' USING errcode='42501';END IF;
 SELECT * INTO trial_row FROM commercial_private.grants
 WHERE store_id=p_store AND subscription_id=o.contract_id
  AND quote_id=q.id AND kind='trial' AND revoked_at IS NULL;
 IF FOUND THEN
  RETURN jsonb_build_object('trialId',trial_row.id,'startsOn',trial_row.valid_from,
   'endsExclusive',trial_row.valid_until_exclusive,'reused',true,'paid',false);
 END IF;
 IF o.state<>'reserved' OR q.expires_on<today
  OR EXISTS(SELECT 1 FROM commercial_private.grants WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM public.personalized_trials WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM commercial_private.coverage WHERE store_id=p_store)
 THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_NOT_ELIGIBLE' USING errcode='42501';END IF;
 INSERT INTO commercial_private.grants(
  subscription_id,store_id,quote_id,kind,valid_from,valid_until_exclusive,
  granted_by,audit_reference)
 VALUES(o.contract_id,p_store,q.id,'trial',today,today+30,p_actor,
  'self-serve-30-days:merchant-consent:'||p_operation::text)
 RETURNING * INTO trial_row;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,o.id,'trial_self_service',
  jsonb_build_object('grantId',trial_row.id,'startsOn',today,
   'endsExclusive',today+30,'actor',p_actor,'noPayment',true));
 RETURN jsonb_build_object('trialId',trial_row.id,'startsOn',trial_row.valid_from,
   'endsExclusive',trial_row.valid_until_exclusive,'reused',false,'paid',false);
END $$;
REVOKE ALL ON FUNCTION public.commercial_start_trial(uuid,uuid,uuid,boolean)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_start_trial(uuid,uuid,uuid,boolean)
 TO service_role;

CREATE OR REPLACE FUNCTION public.media_temp_claim_cleanup(max_batch integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'MEDIA_TEMP_SERVICE_ONLY' USING errcode='42501';END IF;
 IF max_batch IS NULL OR max_batch NOT BETWEEN 1 AND 50 THEN
  RAISE EXCEPTION 'MEDIA_TEMP_CLEANUP_BATCH_INVALID' USING errcode='22023'; END IF;
 WITH due AS(
  SELECT t.store_id,t.object_key FROM public.media_temp_uploads t
  WHERE t.state IN ('staged','promoting','promoted','failed','cancelled','deleting')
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

CREATE OR REPLACE FUNCTION public.media_temp_finish_cleanup(shop uuid,object_key text,lease uuid,ok boolean)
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
   AND state='deleting' AND lease_token=lease AND lease_until>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'MEDIA_TEMP_CLEANUP_LEASE_STALE' USING errcode='42501';END IF;
 INSERT INTO public.media_temp_audit(store_id,object_key,outcome)
 VALUES(shop,object_key,CASE WHEN ok THEN 'deleted' ELSE 'retry' END);
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.media_temp_finish_cleanup(uuid,text,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.media_temp_finish_cleanup(uuid,text,uuid,boolean)
 TO service_role;

-- Control reads are directly accessible to authenticated RPC callers, not
-- only the Worker. Recheck the same live session/factor/revocation boundary.
CREATE OR REPLACE FUNCTION billing_private.require_replay_admin()
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); claims jsonb:=auth.jwt();
 sid text:=claims->>'session_id'; exp text:=claims->>'exp';
BEGIN
 IF actor IS NULL OR claims->>'aal' IS DISTINCT FROM 'aal2'
 OR sid IS NULL OR sid !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
 OR exp IS NULL OR exp !~ '^[0-9]{1,12}$'
 THEN RAISE insufficient_privilege;END IF;
 IF control_private.verified_admin_session(actor,sid::uuid,exp::bigint) IS NOT TRUE
 THEN RAISE insufficient_privilege;END IF;
 RETURN actor;
END $$;
REVOKE ALL ON FUNCTION billing_private.require_replay_admin() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
