-- M2: one durable queue and the existing stock/order authority.
-- No data migration, new table, provider traffic or runtime activation.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';

-- The existing external identity index remains the single uniqueness authority.
-- Legacy rows without environment are not adopted by this motor.
ALTER TABLE public.orders ADD COLUMN marketplace_environment text
 CHECK(marketplace_environment IS NULL OR
 (channel IN ('mercado_livre','shopee','tiktok_shop') AND marketplace_environment IN ('sandbox','production')));

CREATE FUNCTION public.marketplace_resolve_account(p_channel text,p_environment text,p_account text)
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT c.store_id FROM public.commerce_connections c
 WHERE c.provider=p_channel AND c.environment=p_environment AND c.provider_user_id=p_account
 AND p_channel IN ('mercado_livre','shopee','tiktok_shop') AND p_environment IN ('sandbox','production')
$$;

CREATE FUNCTION public.marketplace_admit(p_shop uuid,p_channel text,p_environment text,p_account text,
 p_event text,p_resource text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE prior text;
BEGIN
 IF public.marketplace_resolve_account(p_channel,p_environment,p_account) IS DISTINCT FROM p_shop
 OR p_shop IS NULL THEN RAISE EXCEPTION 'MARKETPLACE_CONNECTION_DENIED' USING ERRCODE='42501'; END IF;
 IF p_event IS NULL OR p_resource IS NULL OR p_event<>trim(p_event) OR p_resource<>trim(p_resource)
 OR length(p_event) NOT BETWEEN 1 AND 200 OR length(p_resource) NOT BETWEEN 1 AND 200
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA' USING ERRCODE='22023'; END IF;
 INSERT INTO public.marketplace_jobs(store_id,channel,environment,channel_account_id,kind,job_key,resource_key)
 VALUES(p_shop,p_channel,p_environment,p_account,'webhook',p_event,p_resource)
 ON CONFLICT(store_id,channel,environment,channel_account_id,kind,job_key) DO NOTHING;
 IF FOUND THEN RETURN 'queued'; END IF;
 SELECT resource_key INTO prior FROM public.marketplace_jobs
 WHERE store_id=p_shop AND channel=p_channel AND environment=p_environment
 AND channel_account_id=p_account AND kind='webhook' AND job_key=p_event;
 IF prior IS DISTINCT FROM p_resource THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH' USING ERRCODE='23505'; END IF;
 RETURN 'duplicate';
END $$;

-- Shared channel/environment cooldown; only two existing columns are writable
-- by the trusted backend. Never grant registry mutation to a client role.
GRANT UPDATE(marketplace_sandbox_retry_at,marketplace_production_retry_at)
 ON public.commerce_channels TO service_role;

CREATE FUNCTION public.marketplace_claim(p_channel text,p_environment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.marketplace_jobs%rowtype; at_now timestamptz:=clock_timestamp(); n integer;
BEGIN
 IF p_channel IS NULL OR p_channel NOT IN ('mercado_livre','shopee','tiktok_shop')
 OR p_environment IS NULL OR p_environment NOT IN ('sandbox','production')
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('marketplace:'||p_channel||':'||p_environment,90127));
 at_now:=clock_timestamp();
 IF EXISTS(SELECT 1 FROM public.commerce_channels WHERE code=p_channel AND
  (CASE WHEN p_environment='sandbox' THEN marketplace_sandbox_retry_at ELSE marketplace_production_retry_at END)>at_now)
 THEN RETURN NULL; END IF;
 -- Bounded recovery; an expired WRITE lease is uncertain and never replayed.
 FOR n IN 1..5 LOOP
  SELECT cand.* INTO j FROM public.marketplace_jobs cand
  WHERE cand.channel=p_channel AND cand.environment=p_environment AND
   ((cand.state IN ('queued','retry') AND cand.next_attempt_at<=at_now) OR (cand.state='processing' AND cand.lease_until<=at_now))
  AND (cand.state='processing' OR cand.kind IN ('webhook','reconcile','orders') OR NOT EXISTS(
   SELECT 1 FROM public.marketplace_jobs other
   WHERE other.id<>cand.id AND other.store_id=cand.store_id AND other.channel=cand.channel
   AND other.environment=cand.environment AND other.channel_account_id=cand.channel_account_id
   AND other.resource_key=cand.resource_key AND other.kind NOT IN ('webhook','reconcile','orders')
   AND (other.state='processing' OR (other.state='quarantined' AND other.last_error_code='AMBIGUOUS_WRITE'))))
  ORDER BY CASE WHEN cand.state='processing' THEN cand.lease_until ELSE cand.next_attempt_at END,cand.id
  LIMIT 1 FOR UPDATE OF cand SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF j.attempts>=12 OR (j.state='processing' AND j.kind NOT IN ('webhook','reconcile','orders')) THEN
   UPDATE public.marketplace_jobs SET state='quarantined',lease_id=NULL,lease_until=NULL,finished_at=at_now,
    last_error_code=CASE WHEN j.kind NOT IN ('webhook','reconcile','orders') THEN 'AMBIGUOUS_WRITE' ELSE 'LEASE_EXHAUSTED' END
   WHERE id=j.id;
   CONTINUE;
  END IF;
  UPDATE public.marketplace_jobs SET state='processing',attempts=attempts+1,lease_id=gen_random_uuid(),
   lease_until=at_now+interval '2 minutes',finished_at=NULL WHERE id=j.id RETURNING * INTO j;
  RETURN jsonb_build_object('id',j.id,'scope',jsonb_build_object('storeId',j.store_id,'channel',j.channel,
   'environment',j.environment,'accountId',j.channel_account_id),'kind',j.kind,'jobKey',j.job_key,
   'resourceKey',j.resource_key,'attempts',j.attempts,'leaseId',j.lease_id,'desiredVersion',j.desired_version);
 END LOOP;
 RETURN NULL;
END $$;

CREATE FUNCTION public.marketplace_finish(p_channel text,p_environment text,p_job uuid,p_lease uuid,
 p_state text,p_code text DEFAULT NULL,p_retry_at timestamptz DEFAULT NULL,p_cooldown timestamptz DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.marketplace_jobs%rowtype; at_now timestamptz; final_state text;
BEGIN
 IF p_channel IS NULL OR p_channel NOT IN ('mercado_livre','shopee','tiktok_shop')
 OR p_environment IS NULL OR p_environment NOT IN ('sandbox','production')
 OR p_state IS NULL OR p_state NOT IN ('done','retry','quarantined')
 OR (p_state='done' AND (p_code IS NOT NULL OR p_retry_at IS NOT NULL OR p_cooldown IS NOT NULL))
 OR (p_state<>'done' AND (p_code IS NULL OR p_code NOT IN ('AUTH_REQUIRED','RATE_LIMIT','INVALID_PROVIDER_DATA',
  'CONNECTION_DENIED','IDENTITY_MISMATCH','AMBIGUOUS_WRITE','TRANSIENT_READ','STOCK_REVIEW','UNSUPPORTED_OPERATION')))
 OR (p_state='retry' AND (p_retry_at IS NULL OR p_code NOT IN ('RATE_LIMIT','TRANSIENT_READ')))
 OR (p_cooldown IS NOT NULL AND p_code IS DISTINCT FROM 'RATE_LIMIT')
 OR (p_code='RATE_LIMIT' AND p_cooldown IS NULL)
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('marketplace:'||p_channel||':'||p_environment,90127));
 at_now:=clock_timestamp();
 SELECT * INTO j FROM public.marketplace_jobs WHERE id=p_job AND channel=p_channel AND environment=p_environment
 AND state='processing' AND lease_id=p_lease AND lease_until>at_now FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Retry safe reads or an explicit provider rate-limit rejection, not ambiguous writes.
 IF p_state='retry' AND j.kind NOT IN ('webhook','reconcile','orders') AND p_code<>'RATE_LIMIT'
 THEN RAISE EXCEPTION 'MARKETPLACE_AMBIGUOUS_WRITE'; END IF;
 IF p_cooldown IS NOT NULL THEN
  IF p_cooldown>at_now+interval '13 hours' THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA'; END IF;
  IF p_environment='sandbox' THEN
   UPDATE public.commerce_channels SET marketplace_sandbox_retry_at=greatest(marketplace_sandbox_retry_at,p_cooldown,at_now+interval '1 minute') WHERE code=p_channel;
  ELSE
   UPDATE public.commerce_channels SET marketplace_production_retry_at=greatest(marketplace_production_retry_at,p_cooldown,at_now+interval '1 minute') WHERE code=p_channel;
  END IF;
 END IF;
 final_state:=CASE WHEN p_state='retry' AND j.attempts>=12 THEN 'quarantined' ELSE p_state END;
 UPDATE public.marketplace_jobs SET state=final_state,last_error_code=p_code,lease_id=NULL,lease_until=NULL,
  finished_at=CASE WHEN final_state IN ('done','quarantined') THEN at_now ELSE NULL END,
  next_attempt_at=CASE WHEN final_state='retry' THEN greatest(at_now+interval '5 seconds',p_retry_at,p_cooldown) ELSE next_attempt_at END
 WHERE id=j.id;
 RETURN true;
END $$;

-- Stock key is derived here, never supplied by a webhook. Store scope is
-- independently enforced by commerce_stock_effects' existing unique key.
CREATE FUNCTION public.marketplace_stock_key(p_channel text,p_environment text,p_account text,p_order text,p_action text,p_return uuid DEFAULT NULL)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT 'marketplace:'||encode(sha256(convert_to(jsonb_build_array(p_channel,p_environment,p_account,p_order,p_action,p_return)::text,'UTF8')),'hex')
$$;

-- Canonical listing lookup, stable per-line identity and monetary facts.
-- Sort by provider identity, not arbitrary webhook order. No provider body/PII.
CREATE FUNCTION public.marketplace_order_lines(p_shop uuid,p_channel text,p_environment text,p_account text,p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE x jsonb; link public.marketplace_listings%rowtype; result jsonb:='[]'::jsonb;
BEGIN
 IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 500
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA' USING ERRCODE='22023'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(p_lines) ORDER BY value->>'externalListingId' COLLATE "C",value->>'externalVariantId' COLLATE "C" LOOP
  IF jsonb_typeof(x) IS DISTINCT FROM 'object'
   OR jsonb_typeof(x->'externalListingId') IS DISTINCT FROM 'string'
   OR jsonb_typeof(x->'externalVariantId') IS DISTINCT FROM 'string'
   OR length(trim(x->>'externalListingId')) NOT BETWEEN 1 AND 200
   OR length(x->>'externalVariantId')>200
   OR jsonb_typeof(x->'quantity') IS DISTINCT FROM 'number'
   OR coalesce(x->>'quantity','') !~ '^[1-9][0-9]{0,2}$'
   OR jsonb_typeof(x->'unitPriceCents') IS DISTINCT FROM 'number'
   OR coalesce(x->>'unitPriceCents','') !~ '^(0|[1-9][0-9]{0,9})$'
   OR (x->>'unitPriceCents')::numeric>2147483647
  THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA' USING ERRCODE='22023'; END IF;
  SELECT * INTO link FROM public.marketplace_listings WHERE store_id=p_shop AND channel=p_channel
   AND environment=p_environment AND channel_account_id=p_account AND external_listing_id=x->>'externalListingId'
   AND external_variant_id=x->>'externalVariantId' AND status IN ('active','paused','closed');
  IF NOT FOUND THEN RAISE EXCEPTION 'MARKETPLACE_STOCK_REVIEW'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(result) y WHERE y->>'externalListingId'=link.external_listing_id
    AND y->>'externalVariantId'=link.external_variant_id)
  THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA'; END IF;
  result:=result||jsonb_build_array(jsonb_build_object('variant',link.variant_id,'name','Produto do marketplace',
    'label',link.external_listing_id,'quantity',(x->>'quantity')::integer,'price_cents',(x->>'unitPriceCents')::integer,
    'externalListingId',link.external_listing_id,'externalVariantId',link.external_variant_id,'externalProductId',link.external_product_id));
 END LOOP;
 RETURN result;
END $$;

-- Only trusted server calls after verifying provider signature, authenticated
-- resource identity and commercial right. DB repeats lease and seller checks.
-- Same shop advisory mutex as the canonical stock writer, before any order write.
CREATE FUNCTION public.marketplace_reconcile_order(p_job uuid,p_lease uuid,p_snapshot jsonb)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.marketplace_jobs%rowtype; o public.orders%rowtype;
 items jsonb; lines jsonb; state_value text; action_value text; effect text; event_key text;
 total bigint; local_return uuid; order_ref text;
BEGIN
 SELECT * INTO j FROM public.marketplace_jobs WHERE id=p_job;
 IF NOT FOUND THEN RETURN 'lease_lost'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(j.store_id::text,52713));
 SELECT * INTO j FROM public.marketplace_jobs WHERE id=p_job AND lease_id=p_lease AND state='processing'
  AND lease_until>clock_timestamp() AND kind IN ('webhook','reconcile') FOR UPDATE;
 IF NOT FOUND THEN RETURN 'lease_lost'; END IF;
 PERFORM 1 FROM public.commerce_connections c WHERE c.store_id=j.store_id AND c.provider=j.channel
  AND c.environment=j.environment AND c.provider_user_id=j.channel_account_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MARKETPLACE_CONNECTION_DENIED' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_snapshot) IS DISTINCT FROM 'object' OR p_snapshot->>'accountId' IS DISTINCT FROM j.channel_account_id
 OR p_snapshot->>'environment' IS DISTINCT FROM j.environment OR p_snapshot->>'externalOrderId' IS DISTINCT FROM j.resource_key
 THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH' USING ERRCODE='42501'; END IF;
 order_ref:=p_snapshot->>'externalOrderId'; state_value:=p_snapshot->>'state';
 IF length(trim(order_ref)) NOT BETWEEN 1 AND 200 OR state_value IS NULL
 OR state_value NOT IN ('reserved','sold','canceled','return_inspected','observe')
 OR jsonb_typeof(p_snapshot->'totalCents') IS DISTINCT FROM 'number'
 OR coalesce(p_snapshot->>'totalCents','') !~ '^(0|[1-9][0-9]{0,9})$'
 OR (p_snapshot->>'totalCents')::numeric>2147483647
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA' USING ERRCODE='22023'; END IF;
 total:=(p_snapshot->>'totalCents')::bigint;
 items:=public.marketplace_order_lines(j.store_id,j.channel,j.environment,j.channel_account_id,p_snapshot->'lines');
 SELECT jsonb_agg(jsonb_build_object('variant_id',v,'quantity',qty) ORDER BY v) INTO lines
 FROM (SELECT (x->>'variant')::uuid v,sum((x->>'quantity')::bigint) qty FROM jsonb_array_elements(items) x GROUP BY 1) agg;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(lines) x WHERE (x->>'quantity')::bigint>999)
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA'; END IF;
 SELECT * INTO o FROM public.orders WHERE store_id=j.store_id AND channel=j.channel
 AND channel_account_id=j.channel_account_id AND external_order_id=order_ref FOR UPDATE;
 IF FOUND THEN
  IF o.marketplace_environment IS DISTINCT FROM j.environment OR o.items IS DISTINCT FROM items OR o.total_cents<>total
  THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 ELSE
  IF state_value='return_inspected' THEN RETURN 'needs_review'; END IF;
  INSERT INTO public.orders(store_id,channel,channel_account_id,external_order_id,marketplace_environment,
   status,buyer,total_cents,items,request_id)
  VALUES(j.store_id,j.channel,j.channel_account_id,order_ref,j.environment,'pending','Comprador do marketplace',total,items,gen_random_uuid())
  RETURNING * INTO o;
  INSERT INTO public.commerce_order_listings(store_id,order_id,line_index,variant_id,external_listing_id,external_product_id)
  SELECT j.store_id,o.id,(ordinality-1)::integer,(x->>'variant')::uuid,x->>'externalListingId',x->>'externalProductId'
  FROM jsonb_array_elements(items) WITH ORDINALITY AS t(x,ordinality);
 END IF;
 IF state_value='observe' THEN RETURN 'applied'; END IF;
 IF state_value='sold' AND o.status='canceled' THEN RETURN 'needs_review'; END IF;
 IF state_value='reserved' AND (o.status='canceled' OR o.stock_debited_at IS NOT NULL) THEN RETURN 'already_applied'; END IF;
 IF state_value='sold' AND o.stock_debited_at IS NOT NULL THEN RETURN 'already_applied'; END IF;
 IF state_value='canceled' AND o.status='canceled' THEN RETURN 'already_applied'; END IF;
 action_value:=CASE state_value WHEN 'reserved' THEN 'reserve' WHEN 'sold' THEN 'sale'
  WHEN 'canceled' THEN 'release' ELSE 'return' END;
 IF action_value='return' THEN
  IF o.stock_debited_at IS NULL OR coalesce(p_snapshot->>'returnId','') !~ '^[0-9a-fA-F-]{36}$' THEN RETURN 'needs_review'; END IF;
  local_return:=(p_snapshot->>'returnId')::uuid;
  SELECT jsonb_agg(jsonb_build_object('variant_id',variant_id,'quantity',restock_approved_quantity) ORDER BY variant_id) INTO lines
  FROM public.storefront_return_items WHERE store_id=j.store_id AND order_id=o.id AND return_id=local_return
  AND restock_approved_quantity>0 AND condition='resellable';
  IF lines IS NULL OR NOT EXISTS(SELECT 1 FROM public.storefront_return_cases WHERE id=local_return
   AND store_id=j.store_id AND order_id=o.id AND state IN ('inspected','restocked')) THEN RETURN 'needs_review'; END IF;
 END IF;
 event_key:=public.marketplace_stock_key(j.channel,j.environment,j.channel_account_id,order_ref,action_value,local_return);
 SELECT e.result INTO effect FROM public.commerce_stock_effects e WHERE e.store_id=j.store_id AND e.channel=j.channel
  AND e.event_key=marketplace_reconcile_order.event_key;
 IF FOUND THEN
  -- Revalidate existing return fingerprint via the canonical stock RPC.
  IF action_value='return' THEN
   effect:=public.commerce_apply_stock_operation(j.store_id,j.channel,event_key,action_value,lines,o.id,NULL,local_return);
  END IF;
  IF action_value='reserve' AND effect='applied' AND NOT EXISTS(
   SELECT 1 FROM public.storefront_stock_reservations WHERE store_id=j.store_id AND order_id=o.id
    AND held_until>clock_timestamp() AND released_at IS NULL AND consumed_at IS NULL)
  THEN RETURN 'needs_review'; END IF;
  RETURN CASE WHEN effect IN ('applied','already_released') THEN 'already_applied' ELSE 'needs_review' END;
 END IF;
 IF action_value='release' AND o.stock_debited_at IS NOT NULL THEN
  -- Cancellation alone is never physical restock or proof of refund.
  UPDATE public.orders SET status='canceled' WHERE id=o.id AND store_id=j.store_id;
  RETURN 'applied';
 END IF;
 IF action_value='release' AND NOT EXISTS(SELECT 1 FROM public.storefront_stock_reservations WHERE store_id=j.store_id AND order_id=o.id) THEN
  UPDATE public.orders SET status='canceled' WHERE id=o.id AND store_id=j.store_id;
  RETURN 'applied';
 END IF;
 effect:=public.commerce_apply_stock_operation(j.store_id,j.channel,event_key,action_value,lines,o.id,
  CASE WHEN action_value='reserve' THEN clock_timestamp()+interval '30 minutes' ELSE NULL END,local_return);
 IF action_value='sale' THEN
  UPDATE public.orders SET status='paid',payment_status='paid',paid_at=coalesce(paid_at,clock_timestamp()),
   fulfillment_status=CASE WHEN effect='applied' THEN 'pending' ELSE 'blocked' END,
   stock_debited_at=CASE WHEN effect='applied' THEN clock_timestamp() ELSE stock_debited_at END
  WHERE id=o.id AND store_id=j.store_id;
 ELSIF action_value='release' AND effect IN ('applied','already_released') THEN
  UPDATE public.orders SET status='canceled' WHERE id=o.id AND store_id=j.store_id;
 END IF;
 RETURN CASE WHEN effect IN ('applied','already_released') THEN 'applied' ELSE 'needs_review' END;
END $$;

REVOKE ALL ON FUNCTION public.marketplace_resolve_account(text,text,text),public.marketplace_admit(uuid,text,text,text,text,text),
 public.marketplace_claim(text,text),public.marketplace_finish(text,text,uuid,uuid,text,text,timestamptz,timestamptz),
 public.marketplace_stock_key(text,text,text,text,text,uuid),public.marketplace_order_lines(uuid,text,text,text,jsonb),
 public.marketplace_reconcile_order(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.marketplace_resolve_account(text,text,text),public.marketplace_admit(uuid,text,text,text,text,text),
 public.marketplace_claim(text,text),public.marketplace_finish(text,text,uuid,uuid,text,text,timestamptz,timestamptz),
 public.marketplace_stock_key(text,text,text,text,text,uuid),public.marketplace_order_lines(uuid,text,text,text,jsonb),
 public.marketplace_reconcile_order(uuid,uuid,jsonb) TO service_role;
