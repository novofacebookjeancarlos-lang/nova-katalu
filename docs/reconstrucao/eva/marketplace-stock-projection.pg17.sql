-- M2 stock projection, never an independent balance. Existing variants and
-- reservations are read; only commerce_apply_stock_operation moves stock.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';

ALTER TABLE public.marketplace_listings
 ADD COLUMN desired_stock integer CHECK(desired_stock>=0),
 ADD COLUMN last_synced_stock integer CHECK(last_synced_stock>=0),
 ADD COLUMN last_synced_stock_version bigint CHECK(last_synced_stock_version>0),
 ADD COLUMN stock_checked_at timestamptz,
 ADD CONSTRAINT marketplace_stock_ack_pair CHECK((last_synced_stock IS NULL)=(last_synced_stock_version IS NULL));
ALTER TABLE public.marketplace_jobs ADD COLUMN dispatched_stock integer
 CHECK(dispatched_stock IS NULL OR (kind='stock' AND dispatched_stock>=0));
CREATE INDEX marketplace_listings_stock_scan ON public.marketplace_listings(channel,environment,stock_checked_at,id)
 WHERE status='active';

-- Conservatively split the free balance across active external offers for the
-- same variant and environment, then subtract the listing's individual margin.
-- The unallocated remainder is not advertised. No claim of atomicity with
-- an external checkout: a provider sale can race a local sale.
CREATE FUNCTION public.marketplace_stock_quantity(p_listing uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT greatest(0,
  greatest(0,v.stock::bigint-v.safety_stock-
   (SELECT coalesce(sum(r.quantity),0) FROM public.storefront_stock_reservations r
    WHERE r.store_id=l.store_id AND r.variant_id=l.variant_id AND r.consumed_at IS NULL
    AND r.released_at IS NULL AND r.held_until>clock_timestamp())) /
  greatest(1,(SELECT count(*) FROM public.marketplace_listings x WHERE x.store_id=l.store_id
    AND x.variant_id=l.variant_id AND x.environment=l.environment AND x.status='active'))-l.safety_margin
 )::integer FROM public.marketplace_listings l JOIN public.variants v
  ON v.store_id=l.store_id AND v.id=l.variant_id WHERE l.id=p_listing AND l.status='active'
$$;

CREATE FUNCTION public.marketplace_schedule_stock(p_channel text,p_environment text,p_limit integer DEFAULT 5)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE l public.marketplace_listings%rowtype; qty integer; rev bigint; added integer:=0;
BEGIN
 IF p_channel IS NULL OR p_channel NOT IN ('mercado_livre','shopee','tiktok_shop')
 OR p_environment IS NULL OR p_environment NOT IN ('sandbox','production')
 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 10
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('marketplace:'||p_channel||':'||p_environment,90127));
 IF EXISTS(SELECT 1 FROM public.commerce_channels WHERE code=p_channel AND
  (CASE WHEN p_environment='sandbox' THEN marketplace_sandbox_retry_at ELSE marketplace_production_retry_at END)>clock_timestamp())
 THEN RETURN 0; END IF;
 FOR l IN SELECT x.* FROM public.marketplace_listings x
  WHERE x.channel=p_channel AND x.environment=p_environment AND x.status='active'
   AND (x.stock_checked_at IS NULL OR x.stock_checked_at<=clock_timestamp()-interval '1 minute')
   AND public.marketplace_resolve_account(x.channel,x.environment,x.channel_account_id)=x.store_id
   AND NOT EXISTS(SELECT 1 FROM public.marketplace_jobs j WHERE j.store_id=x.store_id
    AND j.channel=x.channel AND j.environment=x.environment AND j.channel_account_id=x.channel_account_id
    AND j.resource_key=x.id::text AND j.kind NOT IN ('webhook','reconcile','orders')
    AND j.state='quarantined' AND j.last_error_code='AMBIGUOUS_WRITE')
  ORDER BY x.stock_checked_at NULLS FIRST,x.id LIMIT p_limit FOR UPDATE OF x SKIP LOCKED
 LOOP
  qty:=public.marketplace_stock_quantity(l.id);
  IF qty IS NULL THEN CONTINUE; END IF;
  IF l.desired_stock IS DISTINCT FROM qty THEN
   UPDATE public.marketplace_listings SET desired_stock=qty,version=version+1,stock_checked_at=clock_timestamp()
    WHERE id=l.id RETURNING version INTO rev;
   INSERT INTO public.marketplace_jobs(store_id,channel,environment,channel_account_id,kind,job_key,resource_key,desired_version)
   VALUES(l.store_id,l.channel,l.environment,l.channel_account_id,'stock','stock:'||l.id||':'||rev,l.id::text,rev);
   added:=added+1;
  ELSE
   UPDATE public.marketplace_listings SET stock_checked_at=clock_timestamp() WHERE id=l.id;
  END IF;
 END LOOP;
 RETURN added;
END $$;

-- Recompute just before dispatch, supersede obsolete revisions without provider
-- traffic, and persist the exact outgoing quantity under the current lease.
CREATE FUNCTION public.marketplace_stock_payload(p_channel text,p_environment text,p_job uuid,p_lease uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.marketplace_jobs%rowtype; l public.marketplace_listings%rowtype; qty integer; rev bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('marketplace:'||p_channel||':'||p_environment,90127));
 SELECT * INTO j FROM public.marketplace_jobs WHERE id=p_job AND lease_id=p_lease AND state='processing'
 AND lease_until>clock_timestamp() AND kind='stock' AND channel=p_channel AND environment=p_environment FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MARKETPLACE_LEASE_LOST'; END IF;
 IF public.marketplace_resolve_account(j.channel,j.environment,j.channel_account_id) IS DISTINCT FROM j.store_id
 THEN RAISE EXCEPTION 'MARKETPLACE_CONNECTION_DENIED'; END IF;
 IF j.resource_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA'; END IF;
 SELECT * INTO l FROM public.marketplace_listings WHERE id=j.resource_key::uuid AND store_id=j.store_id
 AND channel=j.channel AND environment=j.environment AND channel_account_id=j.channel_account_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 IF l.status<>'active' OR l.version IS DISTINCT FROM j.desired_version THEN RETURN jsonb_build_object('status','superseded'); END IF;
 qty:=public.marketplace_stock_quantity(l.id);
 IF qty IS NULL THEN RAISE EXCEPTION 'MARKETPLACE_STOCK_REVIEW'; END IF;
 IF l.desired_stock IS DISTINCT FROM qty THEN
  UPDATE public.marketplace_listings SET desired_stock=qty,version=version+1,stock_checked_at=clock_timestamp()
   WHERE id=l.id RETURNING version INTO rev;
  INSERT INTO public.marketplace_jobs(store_id,channel,environment,channel_account_id,kind,job_key,resource_key,desired_version)
  VALUES(l.store_id,l.channel,l.environment,l.channel_account_id,'stock','stock:'||l.id||':'||rev,l.id::text,rev);
  RETURN jsonb_build_object('status','superseded');
 END IF;
 UPDATE public.marketplace_jobs SET dispatched_stock=qty WHERE id=j.id;
 RETURN jsonb_build_object('status','ready','listingId',l.id,'version',l.version,'quantity',qty,
  'externalListingId',l.external_listing_id,'externalVariantId',l.external_variant_id,'externalProductId',l.external_product_id);
END $$;

-- Atomic acknowledgment of an explicitly accepted remote stock projection.
-- Ambiguous/expired write leases remain quarantined, never replayed blindly.
CREATE FUNCTION public.marketplace_finish_stock(p_channel text,p_environment text,p_job uuid,p_lease uuid,
 p_listing uuid,p_version bigint,p_quantity integer)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.marketplace_jobs%rowtype;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('marketplace:'||p_channel||':'||p_environment,90127));
 SELECT * INTO j FROM public.marketplace_jobs WHERE id=p_job AND lease_id=p_lease AND state='processing'
 AND lease_until>clock_timestamp() AND kind='stock' AND channel=p_channel AND environment=p_environment FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_listing IS NULL OR p_quantity IS NULL OR p_version IS NULL OR p_quantity<0
 OR j.resource_key IS DISTINCT FROM p_listing::text OR j.desired_version IS DISTINCT FROM p_version
 OR j.dispatched_stock IS DISTINCT FROM p_quantity
 THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 UPDATE public.marketplace_listings SET last_synced_stock=p_quantity,last_synced_stock_version=p_version
 WHERE id=p_listing AND store_id=j.store_id AND channel=j.channel AND environment=j.environment
 AND channel_account_id=j.channel_account_id AND version>=p_version
 AND (last_synced_stock_version IS NULL OR last_synced_stock_version<=p_version);
 IF NOT FOUND THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 IF NOT public.marketplace_finish(p_channel,p_environment,p_job,p_lease,'done')
 THEN RAISE EXCEPTION 'MARKETPLACE_LEASE_LOST'; END IF;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.marketplace_stock_quantity(uuid),public.marketplace_schedule_stock(text,text,integer),
 public.marketplace_stock_payload(text,text,uuid,uuid),public.marketplace_finish_stock(text,text,uuid,uuid,uuid,bigint,integer)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.marketplace_stock_quantity(uuid),public.marketplace_schedule_stock(text,text,integer),
 public.marketplace_stock_payload(text,text,uuid,uuid),public.marketplace_finish_stock(text,text,uuid,uuid,uuid,bigint,integer)
 TO service_role;
