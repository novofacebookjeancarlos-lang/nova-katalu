-- M2 generic publish intent. No real provider, API endpoint or publication.
-- Existing job is the intent until the adapter confirms an external identity.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';

CREATE FUNCTION public.marketplace_enqueue_publication(p_shop uuid,p_channel text,p_environment text,
 p_account text,p_variant uuid,p_request uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE key_value text; prior text;
BEGIN
 IF p_shop IS NULL OR p_variant IS NULL OR p_request IS NULL OR
 public.marketplace_resolve_account(p_channel,p_environment,p_account) IS DISTINCT FROM p_shop
 THEN RAISE EXCEPTION 'MARKETPLACE_CONNECTION_DENIED' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.variants v JOIN public.products p ON p.store_id=v.store_id AND p.id=v.product_id
 WHERE v.store_id=p_shop AND v.id=p_variant AND p.visible)
 THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH' USING ERRCODE='42501'; END IF;
 key_value:='publish:'||p_request::text;
 INSERT INTO public.marketplace_jobs(store_id,channel,environment,channel_account_id,kind,job_key,resource_key)
 VALUES(p_shop,p_channel,p_environment,p_account,'publish',key_value,p_variant::text)
 ON CONFLICT(store_id,channel,environment,channel_account_id,kind,job_key) DO NOTHING;
 IF FOUND THEN RETURN 'queued'; END IF;
 SELECT resource_key INTO prior FROM public.marketplace_jobs WHERE store_id=p_shop AND channel=p_channel
 AND environment=p_environment AND channel_account_id=p_account AND kind='publish' AND job_key=key_value;
 IF prior IS DISTINCT FROM p_variant::text THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 RETURN 'duplicate';
END $$;

CREATE FUNCTION public.marketplace_publication_payload(p_job uuid,p_lease uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.marketplace_jobs%rowtype; result jsonb;
BEGIN
 SELECT * INTO j FROM public.marketplace_jobs WHERE id=p_job AND lease_id=p_lease AND state='processing'
 AND lease_until>clock_timestamp() AND kind='publish';
 IF NOT FOUND THEN RAISE EXCEPTION 'MARKETPLACE_LEASE_LOST'; END IF;
 IF public.marketplace_resolve_account(j.channel,j.environment,j.channel_account_id) IS DISTINCT FROM j.store_id
 THEN RAISE EXCEPTION 'MARKETPLACE_CONNECTION_DENIED'; END IF;
 IF j.resource_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA'; END IF;
 SELECT jsonb_build_object('variantId',v.id,'productId',p.id,'name',p.name,'label',v.label,
  'description',p.description,'priceCents',coalesce(v.price_cents,p.sale_price_cents,p.price_cents),
  'photos',p.photos,'variantPhoto',v.photo,'sku',coalesce(v.sku,p.sku),'barcode',p.barcode,
  'attributes',v.attributes,'requestKey',j.job_key,'initialStock',0)
 INTO result FROM public.variants v JOIN public.products p ON p.store_id=v.store_id AND p.id=v.product_id
 WHERE v.store_id=j.store_id AND v.id=j.resource_key::uuid AND p.visible;
 IF result IS NULL THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 RETURN result;
END $$;

-- Provider ACK and local listing are one transaction. Do not invent external
-- identifiers or publish positive stock before a verified mapping exists.
CREATE FUNCTION public.marketplace_finish_publication(p_channel text,p_environment text,p_job uuid,p_lease uuid,
 p_receipt jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.marketplace_jobs%rowtype; link public.marketplace_listings%rowtype;
 listing text; external_variant text; external_product text; listing_status text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('marketplace:'||p_channel||':'||p_environment,90127));
 SELECT * INTO j FROM public.marketplace_jobs WHERE id=p_job AND lease_id=p_lease AND state='processing'
 AND lease_until>clock_timestamp() AND kind='publish' AND channel=p_channel AND environment=p_environment FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF public.marketplace_resolve_account(j.channel,j.environment,j.channel_account_id) IS DISTINCT FROM j.store_id
 OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object'
 OR p_receipt->>'accountId' IS DISTINCT FROM j.channel_account_id
 OR p_receipt->>'environment' IS DISTINCT FROM j.environment
 OR p_receipt->>'variantId' IS DISTINCT FROM j.resource_key
 OR p_receipt->>'requestKey' IS DISTINCT FROM j.job_key
 OR p_receipt->'confirmedStock' IS DISTINCT FROM '0'::jsonb
 THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 listing:=p_receipt->>'externalListingId'; external_variant:=p_receipt->>'externalVariantId';
 external_product:=p_receipt->>'externalProductId'; listing_status:=p_receipt->>'status';
 IF jsonb_typeof(p_receipt->'externalListingId') IS DISTINCT FROM 'string'
 OR jsonb_typeof(p_receipt->'externalVariantId') IS DISTINCT FROM 'string'
 OR (p_receipt->'externalProductId' IS NOT NULL AND jsonb_typeof(p_receipt->'externalProductId') NOT IN ('string','null'))
 OR length(trim(listing)) NOT BETWEEN 1 AND 200 OR listing<>trim(listing)
 OR length(external_variant)>200 OR (external_product IS NOT NULL AND length(trim(external_product)) NOT BETWEEN 1 AND 200)
 OR listing_status IS NULL OR listing_status NOT IN ('active','paused')
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA'; END IF;
 INSERT INTO public.marketplace_listings(store_id,channel,environment,channel_account_id,variant_id,
  external_listing_id,external_variant_id,external_product_id,status,last_synced_stock,last_synced_stock_version)
 VALUES(j.store_id,j.channel,j.environment,j.channel_account_id,j.resource_key::uuid,listing,external_variant,
  external_product,listing_status,0,1)
 ON CONFLICT(store_id,channel,environment,channel_account_id,external_listing_id,external_variant_id) DO NOTHING;
 IF NOT FOUND THEN
  SELECT * INTO link FROM public.marketplace_listings WHERE store_id=j.store_id AND channel=j.channel
   AND environment=j.environment AND channel_account_id=j.channel_account_id AND external_listing_id=listing
   AND external_variant_id=external_variant;
  IF NOT FOUND OR link.variant_id::text IS DISTINCT FROM j.resource_key OR link.external_product_id IS DISTINCT FROM external_product
  THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 END IF;
 IF NOT public.marketplace_finish(p_channel,p_environment,p_job,p_lease,'done')
 THEN RAISE EXCEPTION 'MARKETPLACE_LEASE_LOST'; END IF;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.marketplace_enqueue_publication(uuid,text,text,text,uuid,uuid),
 public.marketplace_publication_payload(uuid,uuid),public.marketplace_finish_publication(text,text,uuid,uuid,jsonb)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.marketplace_enqueue_publication(uuid,text,text,text,uuid,uuid),
 public.marketplace_publication_payload(uuid,uuid),public.marketplace_finish_publication(text,text,uuid,uuid,jsonb)
 TO service_role;
