-- Núcleo Simples: canonical commercial benefits, expansion offers and trial conversion.
-- Validated in isolated PG17 run 48367494699, job 148532718209.
BEGIN;
-- Candidate only: not yet a production migration.
-- Upgrade standard plan capacity at unchanged price. Existing contracts keep
-- their historical immutable offer IDs, price versions and charges; the 400
-- extra products are an intentional permanent benefit for standard plans.
-- Verify against the canonical replay and active contract/quote fixtures first.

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

-- Candidate only. Existing trial and billing reservation lifecycle, no new writer.
-- No money is charged by starting the trial, and no provider request is scheduled.
-- Existing grants keep their original dates. Seven days applies to new trials.

DO $baseline$
BEGIN
 IF md5(pg_get_functiondef('public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean)'::regprocedure)) <> 'e430a6f1e37261e19242e500a3bf706b' THEN RAISE EXCEPTION 'CORE_TRIAL_BASELINE_CHANGED: billing_bundle_target';END IF;
 IF md5(pg_get_functiondef('public.commercial_access_snapshot(uuid,uuid)'::regprocedure)) <> '0325b0206ebd058ef3214627f20d4ec8' THEN RAISE EXCEPTION 'CORE_TRIAL_BASELINE_CHANGED: commercial_access_snapshot';END IF;
 IF md5(pg_get_functiondef('public.commercial_start_trial(uuid,uuid,uuid,boolean)'::regprocedure)) <> 'c0646e6f5459ec185ed53e8e1e945d43' THEN RAISE EXCEPTION 'CORE_TRIAL_BASELINE_CHANGED: commercial_start_trial';END IF;
END $baseline$;

CREATE OR REPLACE FUNCTION public.commercial_start_trial(p_store uuid, p_actor uuid, p_operation uuid, p_consent boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 IF q.service_code NOT IN ('plan.catalog.base','plan.storefront.base')
  OR EXISTS(SELECT 1 FROM billing_private.bundle_provider_attempts WHERE operation_id=o.id)
  OR EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings WHERE operation_id=o.id)
  OR o.state<>'reserved' OR q.expires_on<today
  OR EXISTS(SELECT 1 FROM commercial_private.grants WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM public.personalized_trials WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM commercial_private.coverage WHERE store_id=p_store)
 THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_NOT_ELIGIBLE' USING errcode='42501';END IF;
 INSERT INTO commercial_private.grants(
  subscription_id,store_id,quote_id,kind,valid_from,valid_until_exclusive,
  granted_by,audit_reference)
 VALUES(o.contract_id,p_store,q.id,'trial',today,today+7,p_actor,
  'self-serve-7-days:merchant-consent:'||p_operation::text)
 RETURNING * INTO trial_row;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,o.id,'trial_self_service',
  jsonb_build_object('grantId',trial_row.id,'startsOn',today,
   'endsExclusive',today+7,'actor',p_actor,'noPayment',true));
 RETURN jsonb_build_object('trialId',trial_row.id,'startsOn',trial_row.valid_from,
   'endsExclusive',trial_row.valid_until_exclusive,'reused',false,'paid',false);
END $function$;

CREATE OR REPLACE FUNCTION public.billing_bundle_target(p_store uuid, p_actor uuid, p_environment text, p_account uuid, p_operation uuid, p_allocate boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE op commercial_private.operations%ROWTYPE; q commercial_private.quotes%ROWTYPE;
 f commercial_private.financial_quotes%ROWTYPE; s public.subscriptions%ROWTYPE; a billing_private.bundle_provider_attempts%ROWTYPE;
 b commercial_private.operation_payment_bindings%ROWTYPE; kind_value text; due date; amount integer;
BEGIN
 IF p_allocate IS NULL OR NOT commercial_private.owner_verified(p_store,p_actor)
 OR NOT public.commercial_verify_account(p_environment,p_account::text)
 THEN RAISE EXCEPTION 'BILLING_BUNDLE_SCOPE' USING ERRCODE='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 SELECT * INTO STRICT op FROM commercial_private.operations WHERE id=p_operation AND store_id=p_store AND actor_id=p_actor
 AND environment=p_environment AND account_id=p_account::text FOR UPDATE;
 SELECT * INTO STRICT q FROM commercial_private.quotes WHERE id=op.quote_id AND store_id=p_store AND actor_id=p_actor
 AND environment=p_environment AND account_id=p_account::text;
 SELECT * INTO STRICT s FROM public.subscriptions WHERE id=op.contract_id AND store_id=p_store AND kind='plan'
 AND provider_environment=p_environment FOR UPDATE;
 IF op.state='failed' OR s.canceled_at IS NOT NULL OR s.cancel_at_period_end THEN RAISE EXCEPTION 'BILLING_BUNDLE_UNAVAILABLE';END IF;
 IF op.operation_kind='initial' THEN kind_value:='initial';amount:=q.bundle_monthly_cents;due:=op.scheduled_for;
  IF s.monthly_cents<>amount AND op.state<>'confirmed' THEN RAISE EXCEPTION 'BILLING_BUNDLE_AMOUNT';END IF;
 ELSE
  SELECT * INTO STRICT f FROM commercial_private.financial_quotes WHERE quote_id=q.id AND subscription_id=s.id AND store_id=p_store
   AND environment=p_environment AND account_id=p_account::text AND contract_revision=op.quoted_revision;
  kind_value:=CASE WHEN f.mode='pix_proportional' THEN 'proportional' ELSE 'scheduled' END;
  amount:=f.charge_cents;due:=f.activation_on;
  IF s.provider_id IS NULL OR s.customer_ref IS NULL THEN RAISE EXCEPTION 'BILLING_BUNDLE_PROVIDER';END IF;
 END IF;
 SELECT * INTO a FROM billing_private.bundle_provider_attempts WHERE operation_id=op.id;
 IF p_allocate AND a.operation_id IS NULL AND op.state='reserved' AND kind_value<>'scheduled' THEN
  -- On an explicit first payment after a genuine trial, establish today's
  -- due date and a fresh operational payment window, without changing the
  -- accepted quote, monthly price, coverage or provider identity.
  IF kind_value='initial' AND EXISTS(
   SELECT 1 FROM commercial_private.grants g
   WHERE g.store_id=p_store AND g.subscription_id=s.id AND g.quote_id=q.id
    AND g.kind='trial' AND g.revoked_at IS NULL AND g.valid_from<=(now() AT TIME ZONE 'America/Sao_Paulo')::date
  ) AND NOT EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings x WHERE x.operation_id=op.id)
  THEN
   due:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
   UPDATE commercial_private.operations SET scheduled_for=due,
    valid_until=((due+3)::timestamp AT TIME ZONE 'America/Sao_Paulo'),updated_at=clock_timestamp()
   WHERE id=op.id RETURNING * INTO op;
   INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
   VALUES(p_store,op.id,'trial_payment_requested',
    jsonb_build_object('quoteId',q.id,'dueOn',due,'amountCents',amount,'actor',p_actor));
  END IF;
  IF op.valid_until<=clock_timestamp() OR due IS NULL OR amount<500 THEN RAISE EXCEPTION 'BILLING_BUNDLE_EXPIRED';END IF;
  IF p_environment='production' AND NOT billing_private.production_sales_allowed(p_account) AND
    (kind_value<>'initial' OR NOT billing_private.controlled_initial_sale(
      p_store,p_actor,p_account,p_operation,q.id,false))
  THEN RAISE EXCEPTION 'BILLING_BUNDLE_CREATION_DISABLED';END IF;
  IF kind_value='initial' THEN
   IF s.provider_id IS NOT NULL OR s.creating_since IS NOT NULL OR s.paid_until IS NOT NULL
   THEN RAISE EXCEPTION 'BILLING_INITIAL_ALREADY_STARTED';END IF;
   UPDATE public.subscriptions SET first_due_on=due WHERE id=s.id RETURNING * INTO s;
  END IF;
  INSERT INTO billing_private.bundle_provider_attempts(operation_id,subscription_id,kind,due_on)
   VALUES(op.id,s.id,kind_value,due) RETURNING * INTO a;
  UPDATE commercial_private.operations SET state='pending',updated_at=clock_timestamp() WHERE id=op.id RETURNING * INTO op;
 END IF;
 SELECT * INTO b FROM commercial_private.operation_payment_bindings WHERE operation_id=op.id;
 RETURN jsonb_build_object('operationId',op.id,'quoteId',q.id,'subscriptionId',s.id,'storeId',s.store_id,
  'environment',op.environment,'accountId',op.account_id,'state',op.state,'kind',kind_value,
  'amountCents',amount,'monthlyCents',q.bundle_monthly_cents,'dueOn',due,'renewalOn',f.renewal_on,
  'validUntil',op.valid_until,'reference',op.external_reference,'reserved',a.operation_id IS NOT NULL,
  'attemptedAt',a.attempted_at,'paymentId',b.provider_payment_id,'contract',to_jsonb(s));
END $function$;

CREATE OR REPLACE FUNCTION public.commercial_access_snapshot(shop uuid, actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF NOT commercial_private.owner_verified(shop,actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCESS_SCOPE' USING errcode='42501';END IF;
 result:=commercial_private.rights(shop);
 RETURN result||jsonb_build_object(
  'projectedItems',commercial_private.projected_items(shop),
  -- Read-only UI hint, not an authorization grant. commercial_start_trial
  -- independently verifies ownership, scope, consent and eligibility under lock.
  'trialOffer',(
   SELECT jsonb_build_object('operationId',op.id,'days',7)
   FROM commercial_private.operations op
   JOIN commercial_private.quotes q ON q.id=op.quote_id AND q.store_id=op.store_id AND q.actor_id=op.actor_id
   WHERE op.store_id=shop AND op.actor_id=actor AND op.operation_kind='initial'
    AND op.state='reserved' AND q.change_kind='initial'
    AND q.expires_on>=(now() AT TIME ZONE 'America/Sao_Paulo')::date
    AND q.service_code IN ('plan.catalog.base','plan.storefront.base')
    AND (SELECT count(*) FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id)=1
    AND EXISTS(SELECT 1 FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id AND qi.kind='base' AND qi.quantity=1)
    AND NOT EXISTS(SELECT 1 FROM commercial_private.grants g WHERE g.store_id=shop)
    AND NOT EXISTS(SELECT 1 FROM public.billing_charges c WHERE c.store_id=shop)
    AND NOT EXISTS(SELECT 1 FROM public.personalized_trials t WHERE t.store_id=shop)
    AND NOT EXISTS(SELECT 1 FROM commercial_private.coverage c WHERE c.store_id=shop)
    AND NOT EXISTS(SELECT 1 FROM billing_private.bundle_provider_attempts a WHERE a.operation_id=op.id)
    AND NOT EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b WHERE b.operation_id=op.id)
   ORDER BY op.created_at LIMIT 1),
  'pendingOperations',(
   SELECT coalesce(jsonb_agg(jsonb_build_object(
     'operationId',op.id,'quoteId',op.quote_id,'kind',op.operation_kind,
     'state',op.state,'scheduledFor',op.scheduled_for,
     'validUntil',op.valid_until,'quotedRevision',op.quoted_revision)
    ORDER BY op.created_at),'[]'::jsonb)
   FROM commercial_private.operations op
   WHERE op.store_id=shop AND op.state IN ('reserved','pending','reconciling')));
END $function$;

REVOKE ALL ON FUNCTION public.commercial_start_trial(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_start_trial(uuid,uuid,uuid,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.billing_bundle_target(uuid,uuid,text,uuid,uuid,boolean) TO service_role;
REVOKE ALL ON FUNCTION public.commercial_access_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_access_snapshot(uuid,uuid) TO service_role;
COMMIT;
