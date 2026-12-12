-- Candidate only: not yet a production migration.
-- Upgrade standard plan capacity at unchanged price. Existing contracts keep
-- their historical immutable offer IDs, price versions and charges; the 400
-- extra products are an intentional permanent benefit for standard plans.
-- Verify against the canonical replay and active contract/quote fixtures first.
BEGIN;
DO $check$
DECLARE d record;
BEGIN
 IF md5(pg_get_functiondef('commercial_private.rights(uuid)'::regprocedure)) <> 'df6a4902b69ebaf629ca95d2fe9d6d1c'
 THEN RAISE EXCEPTION 'CORE_RIGHTS_BASELINE_CHANGED'; END IF;
 FOR d IN SELECT * FROM (VALUES ('plan.catalog.base',1490),('plan.storefront.base',1990)) v(code,cents)
 LOOP
  PERFORM pg_advisory_xact_lock(pg_catalog.hashtextextended(d.code,92061209));
  IF NOT EXISTS (SELECT 1 FROM commercial_private.offer_definitions def
   JOIN commercial_private.offer_availability a ON a.service_code=def.code
   JOIN commercial_private.offers o ON o.id=a.current_offer_id
   WHERE def.code=d.code AND def.kind='base' AND def.status='available'
    AND def.private_store_id IS NULL AND def.product_units=100 AND def.photo_units=5
    AND o.price_version='launch-2026-12-v1' AND o.unit_cents=d.cents
    AND o.limits=jsonb_build_object('products',100,'photos_per_product',5))
  THEN RAISE EXCEPTION 'CORE_BASE_OFFER_CHANGED: %',d.code; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM commercial_private.offers WHERE price_version='core-2026-12-v1')
 THEN RAISE EXCEPTION 'CORE_REVISION_ALREADY_EXISTS'; END IF;
END $check$;

-- Explicit benefit migration; never use the generic Control mutation to bypass
-- frozen definition semantics. Only standard base product units are increased.
UPDATE commercial_private.offer_definitions SET product_units=500,updated_at=now()
 WHERE code IN ('plan.catalog.base','plan.storefront.base');

INSERT INTO commercial_private.offers(service_code,price_version,label,currency,cycle,
 unit_cents,min_quantity,max_quantity,limits,sellable,feature_enabled)
SELECT o.service_code,'core-2026-12-v1',o.label,o.currency,o.cycle,o.unit_cents,
 o.min_quantity,o.max_quantity,jsonb_build_object('products',500,'photos_per_product',5),
 o.sellable,o.feature_enabled
FROM commercial_private.offer_availability a
JOIN commercial_private.offers o ON o.id=a.current_offer_id
WHERE a.service_code IN ('plan.catalog.base','plan.storefront.base');

UPDATE commercial_private.offer_availability a
 SET current_offer_id=o.id,updated_at=now()
FROM commercial_private.offers o
WHERE o.service_code=a.service_code AND o.price_version='core-2026-12-v1'
 AND a.service_code IN ('plan.catalog.base','plan.storefront.base');

-- Proposed quantity-only packages. Price publication is part of the same
-- reviewed launch, not a second subscription or a frontend price table.
-- Fail closed if the actual catalog has been changed meanwhile.
DO $expansions$
DECLARE pack record; offer_id uuid;
BEGIN
 FOR pack IN SELECT * FROM (VALUES
   ('expansion.products.plus100',100,0,290,100),
   ('expansion.photos.plus5',0,5,490,20)
 ) v(code,products,photos,cents,max_qty)
 LOOP
  PERFORM pg_advisory_xact_lock(pg_catalog.hashtextextended(pack.code,92061209));
  IF NOT EXISTS(SELECT 1 FROM commercial_private.offer_definitions d
   WHERE d.code=pack.code AND d.kind='expansion' AND d.status='draft'
    AND d.sales_mode='any' AND d.private_store_id IS NULL AND d.service_key IS NULL
    AND d.dependencies='{}'::text[] AND d.product_units=pack.products
    AND d.photo_units=pack.photos AND d.max_item_quantity=pack.max_qty)
   OR EXISTS(SELECT 1 FROM commercial_private.offers o WHERE o.service_code=pack.code)
   OR EXISTS(SELECT 1 FROM commercial_private.offer_availability a WHERE a.service_code=pack.code)
  THEN RAISE EXCEPTION 'CORE_EXPANSION_BASELINE_CHANGED: %',pack.code; END IF;
  UPDATE commercial_private.offer_definitions SET status='available',updated_at=now()
   WHERE code=pack.code;
  INSERT INTO commercial_private.offers(service_code,price_version,label,currency,cycle,
   unit_cents,min_quantity,max_quantity,limits,sellable,feature_enabled)
  SELECT d.code,'core-2026-12-v1',d.display_name,'BRL','MONTHLY',pack.cents,1,1,
   jsonb_build_object('products',d.product_units,'photos_per_product',d.photo_units),true,true
  FROM commercial_private.offer_definitions d WHERE d.code=pack.code
  RETURNING id INTO offer_id;
  INSERT INTO commercial_private.offer_availability(service_code,current_offer_id,sales_enabled,feature_enabled)
  VALUES(pack.code,offer_id,true,true);
 END LOOP;
END $expansions$;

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
 -- Standard paid plans include one custom hostname without an addon charge.
 -- Existing explicit grants remain honored; self-service trials use the platform subdomain.
 IF source_value IN ('paid','courtesy','lifetime')
   AND active_codes && ARRAY['plan.catalog.base','plan.storefront.base']::text[]
   AND NOT ('custom_domain'=ANY(services))
 THEN services:=array_append(services,'custom_domain');END IF;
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

-- CREATE OR REPLACE retains the ACL. Explicitly maintain existing private scope.
REVOKE ALL ON FUNCTION commercial_private.rights(uuid) FROM PUBLIC,anon,authenticated,service_role;

DO $verify$
BEGIN
 IF (SELECT count(*) FROM jsonb_array_elements(public.commercial_catalog(NULL)) x
     WHERE x->>'code' IN ('plan.catalog.base','plan.storefront.base')
       AND x->>'version'='core-2026-12-v1'
       AND (x->>'products')::int=500 AND (x->>'photosPerProduct')::int=5
       AND ((x->>'code'='plan.catalog.base' AND (x->>'monthlyUnitCents')::int=1490)
        OR (x->>'code'='plan.storefront.base' AND (x->>'monthlyUnitCents')::int=1990)))<>2
 THEN RAISE EXCEPTION 'CORE_CATALOG_INVALID';END IF;
 IF (SELECT count(*) FROM commercial_private.offers
  WHERE service_code IN ('plan.catalog.base','plan.storefront.base')
   AND price_version='launch-2026-12-v1'
   AND limits=jsonb_build_object('products',100,'photos_per_product',5))<>2
 THEN RAISE EXCEPTION 'CORE_HISTORICAL_OFFER_CHANGED';END IF;
 IF has_function_privilege('anon','commercial_private.rights(uuid)','EXECUTE')
  OR has_function_privilege('authenticated','commercial_private.rights(uuid)','EXECUTE')
  OR has_function_privilege('service_role','commercial_private.rights(uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'CORE_RIGHTS_ACL_CHANGED';END IF;
END $verify$;
COMMIT;
