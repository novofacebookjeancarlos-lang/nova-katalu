-- Global caps for every currently entitled account (paid, trial, courtesy, lifetime).
-- Existing historical offer prices, paid records, over-limit images, and contracts
-- remain intact. Each account currently owns one store.
CREATE OR REPLACE FUNCTION commercial_private.rights(shop uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE store_row public.stores%ROWTYPE; sub public.subscriptions%ROWTYPE;
 cfg_env text; today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
 coverage_end date; grant_row commercial_private.grants%ROWTYPE;
 source_value text:='none'; reason_value text:='not_contracted';
 mode_value text; base_count integer:=0; products_count bigint:=0; photos_count bigint:=0;
 active_codes text[]:='{}'; services text[]:='{}'; active_items jsonb:='[]'::jsonb;
 used_products integer; item record; grant_quote uuid; chosen_base uuid;
BEGIN
 SELECT * INTO store_row FROM public.stores WHERE id=shop;
 IF NOT FOUND OR store_row.suspended_at IS NOT NULL OR
  EXISTS(SELECT 1 FROM control_private.account_blocks b WHERE b.user_id=store_row.owner_id)
  OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=store_row.owner_id
   AND coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
 THEN RETURN jsonb_build_object('allowed',false,'publicAllowed',false,'panelAllowed',false,
   'reason','store_suspended','source','none','mode',null,'limits',null,'services','[]'::jsonb);END IF;
 SELECT * INTO sub FROM public.subscriptions WHERE store_id=shop AND kind='plan';
 IF NOT FOUND OR sub.status='canceled' OR sub.canceled_at IS NOT NULL
 OR EXISTS(SELECT 1 FROM billing_private.plan_cancellations pc WHERE pc.subscription_id=sub.id AND pc.store_id=shop AND pc.cutoff<=today)
 THEN RETURN jsonb_build_object('allowed',false,'publicAllowed',false,'panelAllowed',false,
   'reason','not_contracted','source','none','mode',null,'limits',null,'services','[]'::jsonb);END IF;
 SELECT environment INTO cfg_env FROM public.platform_billing_environment WHERE singleton;
 IF sub.provider_environment IS DISTINCT FROM cfg_env
 THEN RETURN jsonb_build_object('allowed',false,'publicAllowed',false,'panelAllowed',false,
   'reason','environment_mismatch','source','none','mode',null,'limits',null,'services','[]'::jsonb);END IF;

 -- Select one active paid base (latest paid upgrade wins). Original base is
 -- retained for rollback if its upgrading charge is refunded during this cycle.
 SELECT i.id INTO chosen_base FROM commercial_private.subscription_items i
 JOIN commercial_private.offer_definitions d ON d.code=i.offer_code AND d.kind='base'
 WHERE i.subscription_id=sub.id AND i.store_id=shop
  AND commercial_private.item_paid_at(i.id,today)
 ORDER BY i.starts_on DESC,i.created_at DESC,i.id DESC LIMIT 1;
 IF chosen_base IS NOT NULL THEN
  source_value:='paid';reason_value:='active';
  SELECT max(c.end_exclusive) INTO coverage_end
  FROM commercial_private.item_coverage a
  JOIN commercial_private.coverage c ON c.id=a.coverage_id
  WHERE a.subscription_item_id=chosen_base AND c.start_on<=today AND today<c.end_exclusive;
 ELSE
  SELECT g.* INTO grant_row FROM commercial_private.grants g
   JOIN commercial_private.quotes q ON q.id=g.quote_id AND q.store_id=g.store_id
    AND q.environment=cfg_env
   WHERE g.store_id=shop AND g.subscription_id=sub.id AND g.revoked_at IS NULL
    AND g.valid_from<=today AND (g.valid_until_exclusive IS NULL OR today<g.valid_until_exclusive)
   ORDER BY g.created_at DESC LIMIT 1;
  IF FOUND THEN source_value:=grant_row.kind;reason_value:='active';grant_quote:=grant_row.quote_id;
  ELSE
   reason_value:=CASE WHEN sub.status='pending' THEN 'awaiting_payment'
    ELSE 'no_verified_item_coverage' END;
   RETURN jsonb_build_object('allowed',false,'publicAllowed',false,'panelAllowed',false,
    'reason',reason_value,'source','none','mode',null,'limits',null,
    'productsUsed',(SELECT count(*) FROM public.products p WHERE p.store_id=shop),
    'services','[]'::jsonb,'activeItems','[]'::jsonb,
    'subscriptionId',sub.id,'commercialRevision',sub.commercial_revision,
    'monthlyTotalCents',sub.monthly_cents,'renewalTargetCents',sub.commercial_target_cents,
    'nextDueOn',sub.renewal_due_on);
  END IF;
 END IF;
 FOR item IN
  SELECT i.id AS item_id,d.code,d.kind,d.sales_mode,d.product_units,d.photo_units,
    d.service_key,d.dependencies,i.quantity,i.price_version,i.monthly_unit_cents
  FROM commercial_private.subscription_items i
  JOIN commercial_private.offer_definitions d ON d.code=i.offer_code
  WHERE source_value='paid' AND i.subscription_id=sub.id AND i.store_id=shop
    AND (d.kind<>'base' OR i.id=chosen_base)
    AND commercial_private.item_paid_at(i.id,today)
  UNION ALL
  SELECT NULL::uuid,d.code,d.kind,d.sales_mode,d.product_units,d.photo_units,
    d.service_key,d.dependencies,q.quantity,q.price_version,q.monthly_unit_cents
  FROM commercial_private.quote_items q
  JOIN commercial_private.offer_definitions d ON d.code=q.offer_code
  WHERE source_value<>'paid' AND q.quote_id=grant_quote
 LOOP
  active_codes:=array_append(active_codes,item.code);
  IF item.kind='base' THEN base_count:=base_count+1;mode_value:=item.sales_mode;END IF;
  IF item.kind IN ('base','expansion') THEN
   products_count:=products_count+item.product_units::bigint*item.quantity::bigint;
   photos_count:=photos_count+item.photo_units::bigint*item.quantity::bigint;
  END IF;
  active_items:=active_items||jsonb_build_array(jsonb_build_object(
   'itemId',item.item_id,'code',item.code,'kind',item.kind,'quantity',item.quantity,
   'priceVersion',item.price_version,'monthlyUnitCents',item.monthly_unit_cents));
 END LOOP;
 IF base_count<>1 OR products_count<1 OR photos_count<1 OR
  products_count>2147483647 OR photos_count>2147483647
 THEN RAISE EXCEPTION 'COMMERCIAL_ENTITLEMENT_INTEGRITY' USING errcode='42501';END IF;
 FOR item IN
  SELECT d.service_key,d.dependencies,d.sales_mode
  FROM commercial_private.subscription_items i
  JOIN commercial_private.offer_definitions d ON d.code=i.offer_code
  WHERE source_value='paid' AND i.subscription_id=sub.id AND i.store_id=shop
    AND d.kind='addon' AND commercial_private.item_paid_at(i.id,today)
  UNION ALL
  SELECT d.service_key,d.dependencies,d.sales_mode
  FROM commercial_private.quote_items q
  JOIN commercial_private.offer_definitions d ON d.code=q.offer_code
  WHERE source_value<>'paid' AND q.quote_id=grant_quote AND d.kind='addon'
 LOOP
  IF item.sales_mode IN ('any',mode_value)
   AND NOT EXISTS(SELECT 1 FROM unnest(item.dependencies) dep WHERE NOT(dep=ANY(active_codes)))
  THEN services:=array_append(services,item.service_key);END IF;
 END LOOP;
 -- IA consumption is not a subscription item. Availability is independent of
 -- pricing and never grants balance. Base must be paid; courtesy addon policy
 -- remains undecided and cannot be inferred from an IA wallet.
 IF source_value='paid' AND EXISTS(SELECT 1 FROM commercial_private.offer_definitions d
  WHERE d.code='service.ai.usage' AND d.kind='consumption' AND d.service_key='ai_usage' AND d.status='available'
  AND (d.private_store_id IS NULL OR d.private_store_id=shop)
  AND d.sales_mode IN ('any',mode_value)
  AND NOT EXISTS(SELECT 1 FROM unnest(d.dependencies) dep WHERE NOT(dep=ANY(active_codes))))
 AND EXISTS(SELECT 1 FROM public.ai_config cfg WHERE cfg.singleton AND cfg.enabled AND cfg.paid_enabled AND cfg.metered_enabled
  AND (NOT cfg.pilot_only OR EXISTS(SELECT 1 FROM public.ai_pilot_stores p WHERE p.store_id=shop)))
 THEN services:=array_append(services,'ai_usage');END IF;
 -- Standard plans include one custom hostname, including their active trial.
 -- No payment, additional quota, or indefinite entitlement is granted.
 IF source_value IN ('paid','courtesy','lifetime','trial')
   AND active_codes && ARRAY['plan.catalog.base','plan.storefront.base']::text[]
   AND NOT ('custom_domain'=ANY(services))
 THEN services:=array_append(services,'custom_domain');END IF;
 -- Platform-wide per-account hard quotas. Product and photo writers, import,
 -- public catalog, media and admin read this same canonical rights state.
 -- Store/account entitlements remain gated; only active rights receive quotas.
 -- Keep historical offer/payment snapshots untouched; no retroactive deletion.
 products_count:=1000;
 photos_count:=6;
 SELECT product_count INTO used_products FROM public.personalized_usage_counters
 WHERE store_id=shop AND initialized_at IS NOT NULL;
 IF used_products IS NULL THEN
  SELECT count(*)::integer INTO used_products FROM public.products WHERE store_id=shop;
 END IF;
 RETURN jsonb_build_object(
  'allowed',true,'publicAllowed',true,'panelAllowed',true,'source',source_value,'reason',reason_value,
  'mode',mode_value,'subscriptionId',sub.id,'commercialRevision',sub.commercial_revision,
  'monthlyTotalCents',sub.monthly_cents,'renewalTargetCents',sub.commercial_target_cents,
  'limits',jsonb_build_object('products',products_count,'photos_per_product',photos_count),
  'productsUsed',used_products,'services',to_jsonb(services),'activeItems',active_items,
  'overCapacity',used_products>products_count,
  'activeUntilExclusive',CASE WHEN source_value='paid' THEN coverage_end ELSE grant_row.valid_until_exclusive END,
  'nextDueOn',sub.renewal_due_on);
END $function$;

CREATE OR REPLACE FUNCTION public.google_feed_source(shop uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare config jsonb; result jsonb; n integer; p_count integer; photo_limit integer;
begin
 config:=public.google_feed_access(shop);
 if config is null or not coalesce((config->>'allowed')::boolean,false) then raise exception 'FEED_ACCESS'; end if;
 if config->>'host' is distinct from config->>'verifiedHost' then raise exception 'FEED_HOST'; end if;
 photo_limit:=(commercial_private.rights(shop)->'limits'->>'photos_per_product')::int;
 select count(*) into p_count from public.products where store_id=shop and visible;
 select count(*) into n from public.variants v join public.products p on p.id=v.product_id and p.store_id=v.store_id where v.store_id=shop and p.visible;
 if p_count>1000 or n>5000 then raise exception 'FEED_LIMIT'; end if;
 select jsonb_build_object('access',config,'slug',s.slug,'name',coalesce(s.published->>'name',s.slug),
  'settings',coalesce(s.published->'settings','{}'::jsonb),
  'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents,'photos',array(select a.url from unnest(media.urls) with ordinality a(url,pos) where a.url=any(p.photos) order by a.pos),
    'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'stock',v.stock,'price_cents',v.price_cents,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'meta',
    case when m.variant_id is not null then to_jsonb(m)-'store_id'-'variant_id' else null end) order by v.id)
    from public.variants v left join public.google_feed_variant_meta m on m.variant_id=v.id and m.store_id=v.store_id
    where v.store_id=shop and v.product_id=p.id),'[]'::jsonb)) order by p.id)
    from public.products p cross join lateral (select commercial_private.public_product_photo_urls(shop,p.id,photo_limit) urls) media where p.store_id=shop and p.visible),'[]'::jsonb))
 into result from public.stores s where s.id=shop;
 return result;
end $function$;

-- Verify that the account ceiling applies to *every* existing active
-- entitlement source, including paid, courtesy, trial and lifetime.
DO $global_cap$
DECLARE bad integer;
BEGIN
 IF NOT exists (select 1 from pg_proc where oid='commercial_private.rights(uuid)'::regprocedure
 AND position('products_count:=1000;' in pg_get_functiondef(oid))>0
 AND position('photos_count:=6;' in pg_get_functiondef(oid))>0)
 THEN RAISE EXCEPTION 'GLOBAL_QUOTA_CANONICAL_MISSING'; END IF;
 SELECT count(*) INTO bad
 FROM public.stores s CROSS JOIN LATERAL commercial_private.rights(s.id) r
 WHERE coalesce((r->>'allowed')::boolean,false)
   AND r->'limits' IS DISTINCT FROM jsonb_build_object('products',1000,'photos_per_product',6);
 IF bad>0 THEN RAISE EXCEPTION 'GLOBAL_QUOTA_INCONSISTENT (% stores)',bad; END IF;
 IF position('p_count>1000' in pg_get_functiondef('public.google_feed_source(uuid)'::regprocedure))=0
 THEN RAISE EXCEPTION 'GLOBAL_QUOTA_FEED_OLD_LIMIT'; END IF;
 RAISE NOTICE 'PASS global 1000 products per account and six unique photos per product';
END $global_cap$;
