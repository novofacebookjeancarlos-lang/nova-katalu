-- Adão canonical contract: no legacy billing offer, frontend price, or addon subscription.
-- Review only; applied after 01 by Eva in disposable PG17 until the cutover is approved.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE FUNCTION commercial_private.owner_verified(shop uuid,actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.stores s
  JOIN auth.users u ON u.id=s.owner_id
  WHERE s.id=shop AND s.owner_id=actor AND s.suspended_at IS NULL
   AND u.email_confirmed_at IS NOT NULL
   AND NOT coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false)
   AND NOT EXISTS(SELECT 1 FROM control_private.account_blocks b WHERE b.user_id=actor))
$$;
REVOKE ALL ON FUNCTION commercial_private.owner_verified(uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION commercial_private.control_verified(actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.platform_admins a
 JOIN auth.users u ON u.id=a.user_id
 WHERE a.user_id=actor AND u.email_confirmed_at IS NOT NULL
 AND NOT coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false)
 AND NOT EXISTS(SELECT 1 FROM control_private.account_blocks b WHERE b.user_id=actor))
$$;
REVOKE ALL ON FUNCTION commercial_private.control_verified(uuid)
 FROM PUBLIC,anon,authenticated,service_role;

-- Public read: unpriced/draft addons are visible with price=NULL and unavailable;
-- only the Control may publish a new immutable price revision.
CREATE FUNCTION public.commercial_catalog(shop uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'code',d.code,'name',d.display_name,'kind',d.kind,'mode',d.sales_mode,
  'products',d.product_units,'photosPerProduct',d.photo_units,
  'service',d.service_key,'dependencies',to_jsonb(d.dependencies),
  'maxQuantity',d.max_item_quantity,'private',d.private_store_id IS NOT NULL,
  'offerId',o.id,'version',o.price_version,'monthlyUnitCents',o.unit_cents,
  'state',case WHEN d.status='available' AND a.sales_enabled AND a.feature_enabled
    AND o.id IS NOT NULL THEN 'available'
    WHEN d.status='draft' THEN 'unpriced'
    ELSE 'paused' END
 ) ORDER BY d.code),'[]'::jsonb)
 FROM commercial_private.offer_definitions d
 LEFT JOIN commercial_private.offer_availability a ON a.service_code=d.code
 LEFT JOIN commercial_private.offers o ON o.id=a.current_offer_id
 WHERE d.private_store_id IS NULL OR (shop IS NOT NULL AND d.private_store_id=shop)
$$;
REVOKE ALL ON FUNCTION public.commercial_catalog(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_catalog(uuid) TO service_role;

-- Minimal store does NOT require banner, categories, photos or onboarding step 6.
-- Server validates the auth user and emails before passing p_actor. PostgreSQL
-- also checks proof of confirmed ownership and prevents two shops on retries.
CREATE FUNCTION public.commercial_ensure_minimal_store(p_actor uuid,p_slug text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE shop uuid; slug_value text;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_actor
   AND u.email_confirmed_at IS NOT NULL
   AND NOT coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
 OR EXISTS(SELECT 1 FROM control_private.account_blocks b WHERE b.user_id=p_actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_IDENTITY_REQUIRED' USING errcode='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text,92061205));
 SELECT s.id INTO shop FROM public.stores s WHERE s.owner_id=p_actor ORDER BY s.id LIMIT 1 FOR UPDATE;
 IF FOUND THEN
  INSERT INTO public.personalized_usage_counters(store_id,product_count,initialized_at)
   SELECT shop,(SELECT count(*)::integer FROM public.products WHERE store_id=shop),now()
   WHERE NOT EXISTS(SELECT 1 FROM public.personalized_usage_counters WHERE store_id=shop);
  INSERT INTO personalized_private.enforced_stores(store_id) VALUES(shop) ON CONFLICT DO NOTHING;
  RETURN shop;
 END IF;
 slug_value:=coalesce(NULLIF(trim(p_slug),''),'loja-'||left(replace(p_actor::text,'-',''),18));
 IF slug_value !~ '^[a-z0-9]([a-z0-9-]{1,62}[a-z0-9])$'
 THEN RAISE EXCEPTION 'COMMERCIAL_SLUG_INVALID'; END IF;
 INSERT INTO public.stores(owner_id,slug,draft,onboarding_step,sales_mode)
 VALUES(p_actor,slug_value,'{}'::jsonb,1,'catalog') RETURNING id INTO shop;
 INSERT INTO public.personalized_usage_counters(store_id,product_count,initialized_at)
 VALUES(shop,0,now());
 INSERT INTO personalized_private.enforced_stores(store_id) VALUES(shop);
 RETURN shop;
END $$;
REVOKE ALL ON FUNCTION public.commercial_ensure_minimal_store(uuid,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_ensure_minimal_store(uuid,text) TO service_role;

-- The projected basket includes accepted but still unpaid operations as
-- commercial intent, NEVER as rights. Disjoint pending additions can be quoted
-- without another subscription or a global pending-operation lock.
CREATE FUNCTION commercial_private.projected_items(shop uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE items jsonb:=coalesce(commercial_private.rights(shop)->'activeItems','[]'::jsonb);
 delta record; q_item record;
BEGIN
 FOR delta IN
  SELECT d.offer_code,d.next_quantity,o.id,o.quote_id
  FROM commercial_private.operation_changes d
  JOIN commercial_private.operations o ON o.id=d.operation_id
  JOIN public.subscriptions sub ON sub.id=o.contract_id
  WHERE sub.store_id=shop AND sub.kind='plan'
    AND o.state IN ('reserved','pending','reconciling')
  ORDER BY o.quoted_revision,o.created_at,o.id
 LOOP
  items:=coalesce((SELECT jsonb_agg(e.value)
   FROM jsonb_array_elements(items) e(value)
   WHERE e.value->>'code'<>delta.offer_code),'[]'::jsonb);
  IF delta.next_quantity=0 THEN CONTINUE;END IF;
  SELECT qi.* INTO q_item FROM commercial_private.quote_items qi
   WHERE qi.quote_id=delta.quote_id AND qi.offer_code=delta.offer_code;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_PENDING_QUOTE_MISSING';END IF;
  items:=items||jsonb_build_array(jsonb_build_object(
   'itemId',null,'code',q_item.offer_code,'kind',q_item.kind,
   'quantity',delta.next_quantity,'priceVersion',q_item.price_version,
   'monthlyUnitCents',q_item.monthly_unit_cents,'offerId',q_item.offer_id,
   'pendingOperationId',delta.id));
 END LOOP;
 RETURN items;
END $$;
REVOKE ALL ON FUNCTION commercial_private.projected_items(uuid)
 FROM PUBLIC,anon,authenticated,service_role;

-- Each quote is the complete desired recurring basket, not an addon invoice.
-- The only amount used is the currently published immutable offer revision.
CREATE FUNCTION public.commercial_quote_bundle(
 p_store uuid,p_actor uuid,p_environment text,p_account text,p_items jsonb,
 p_activation_preference text DEFAULT 'immediate'
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE entry jsonb; line jsonb; lines jsonb:='[]'::jsonb;
 item record; definition_row record; selected text[]:='{}';
 base_count integer:=0; base_code text; base_offer uuid;
 base_version text; base_unit integer; base_limits jsonb; bundle_mode text;
 quantity_value integer; amount bigint:=0; part bigint;
 today date:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
 expiry date:=today+2; q_id uuid; q_hash text;
 sub public.subscriptions%ROWTYPE; state jsonb; previous_items jsonb:='[]'::jsonb;
 prior_total integer:=0; previous_revision bigint:=0;
 change_kind text:='initial'; cycle_start date; cycle_end date;
 old_base text; previous_qty integer; new_qty integer; any_change boolean:=false;
 any_decrease boolean:=false; any_increase boolean:=false; base_changed boolean:=false;
 selected_code text; chosen_base uuid;
BEGIN
 IF NOT commercial_private.owner_verified(p_store,p_actor) OR
  NOT public.commercial_verify_account(p_environment,p_account) OR
  NOT EXISTS(SELECT 1 FROM public.platform_billing_environment e
    WHERE e.singleton AND e.environment=p_environment)
 THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_SCOPE' USING errcode='42501';END IF;
 IF p_activation_preference NOT IN ('immediate','next_renewal') OR
  p_activation_preference IS NULL
 THEN RAISE EXCEPTION 'COMMERCIAL_ACTIVATION_PREFERENCE_INVALID';END IF;
 IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50
 THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_ITEMS_INVALID'; END IF;
 PERFORM personalized_private.lock_shop(p_store);
 PERFORM 1 FROM public.stores s WHERE s.id=p_store FOR UPDATE;
 SELECT * INTO sub FROM public.subscriptions WHERE store_id=p_store AND kind='plan';
 IF FOUND THEN
  previous_revision:=sub.commercial_revision;
  state:=commercial_private.rights(p_store);
  IF (state->>'allowed')::boolean IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_REQUIRES_ACTIVE_CONTRACT';END IF;
  previous_items:=commercial_private.projected_items(p_store);
  IF state->>'source'='paid' THEN
   SELECT i.id INTO chosen_base FROM commercial_private.subscription_items i
    JOIN commercial_private.offer_definitions d ON d.code=i.offer_code AND d.kind='base'
    WHERE i.subscription_id=sub.id AND commercial_private.item_paid_at(i.id,today)
    ORDER BY i.starts_on DESC,i.created_at DESC,i.id DESC LIMIT 1;
   SELECT min(c.start_on),max(c.end_exclusive) INTO cycle_start,cycle_end
    FROM commercial_private.item_coverage ic
    JOIN commercial_private.coverage c ON c.id=ic.coverage_id
    WHERE ic.subscription_item_id=chosen_base AND c.start_on<=today AND today<c.end_exclusive;
  ELSE
   -- Roberto's policy schedules addons during trial/courtesy for next renewal.
   p_activation_preference:='next_renewal';
   SELECT g.valid_from,g.valid_until_exclusive INTO cycle_start,cycle_end
    FROM commercial_private.grants g WHERE g.subscription_id=sub.id
     AND g.store_id=p_store AND g.revoked_at IS NULL
     AND g.valid_from<=today AND (g.valid_until_exclusive IS NULL OR today<g.valid_until_exclusive)
    ORDER BY g.created_at DESC LIMIT 1;
  END IF;
  IF cycle_end IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_FINANCIAL_CYCLE_REQUIRED';END IF;
  SELECT (previous_items->0->>'code') INTO old_base FROM jsonb_array_elements(previous_items) e
   WHERE e.value->>'kind'='base' LIMIT 1;
  SELECT coalesce(sum((i.value->>'quantity')::integer*(i.value->>'monthlyUnitCents')::integer),0)::integer
   INTO prior_total FROM jsonb_array_elements(previous_items) AS i(value);
  IF sub.commercial_target_cents IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM commercial_private.operations o WHERE o.contract_id=sub.id
    AND o.state IN ('reserved','pending','reconciling'))
  THEN
   prior_total:=sub.commercial_target_cents;
  END IF;
 END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_items) AS x(value) LOOP
  IF jsonb_typeof(entry)<>'object'
    OR (SELECT count(*) FROM jsonb_object_keys(entry))<>2
    OR NOT (entry ? 'offerId' AND entry ? 'quantity')
    OR coalesce(entry->>'offerId','') !~* '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$'
    OR coalesce(entry->>'quantity','') !~ '^[1-9][0-9]{0,2}$'
  THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_ITEMS_INVALID'; END IF;
  quantity_value:=(entry->>'quantity')::integer;
  SELECT o.id,o.service_code,o.price_version,o.unit_cents,o.limits,o.cycle,
    d.kind,d.sales_mode,d.max_item_quantity,d.dependencies,d.private_store_id
   INTO item FROM commercial_private.offers o
   JOIN commercial_private.offer_definitions d ON d.code=o.service_code
   JOIN commercial_private.offer_availability a ON a.current_offer_id=o.id
    AND a.service_code=o.service_code
   WHERE o.id=(entry->>'offerId')::uuid
    AND a.sales_enabled AND a.feature_enabled AND o.sellable AND o.feature_enabled
    AND d.status='available' AND d.kind<>'consumption'
   FOR SHARE OF o,d,a;
  IF NOT FOUND OR (item.private_store_id IS NOT NULL AND item.private_store_id<>p_store)
   OR item.cycle<>'MONTHLY' OR item.unit_cents<1 OR
   quantity_value>item.max_item_quantity OR item.service_code=ANY(selected)
  THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_NOT_SELLABLE'; END IF;
  selected:=array_append(selected,item.service_code);
  IF item.kind='base' THEN
   IF quantity_value<>1 THEN RAISE EXCEPTION 'COMMERCIAL_BASE_QUANTITY_INVALID';END IF;
   base_count:=base_count+1;
   base_code:=item.service_code;base_offer:=item.id;base_version:=item.price_version;
   base_unit:=item.unit_cents;base_limits:=item.limits;bundle_mode:=item.sales_mode;
  END IF;
  part:=quantity_value::bigint*item.unit_cents::bigint;
  amount:=amount+part;
  IF amount>2147483647 THEN RAISE EXCEPTION 'COMMERCIAL_AMOUNT_OVERFLOW';END IF;
  lines:=lines||jsonb_build_array(jsonb_build_object(
   'offerId',item.id,'code',item.service_code,'version',item.price_version,
   'quantity',quantity_value,'unitCents',item.unit_cents,
   'lineCents',part,'kind',item.kind));
 END LOOP;
 IF base_count<>1 THEN RAISE EXCEPTION 'COMMERCIAL_EXACTLY_ONE_BASE_REQUIRED'; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(lines) AS x(value) LOOP
  SELECT d.* INTO definition_row FROM commercial_private.offer_definitions d WHERE d.code=line->>'code';
  IF definition_row.sales_mode NOT IN ('any',bundle_mode)
   OR EXISTS(SELECT 1 FROM unnest(definition_row.dependencies) dep WHERE NOT(dep=ANY(selected)))
  THEN RAISE EXCEPTION 'COMMERCIAL_DEPENDENCY_OR_MODE_INVALID';END IF;
 END LOOP;
 -- The full desired basket must be validated against the active paid
 -- snapshot. A decrease is always next-cycle; expansions may be proportional.
 IF sub.id IS NOT NULL THEN
  SELECT e.value->>'code' INTO old_base
   FROM jsonb_array_elements(previous_items) AS e(value)
   WHERE e.value->>'kind'='base' LIMIT 1;
  base_changed:=old_base IS DISTINCT FROM base_code;
  FOR selected_code IN
   SELECT code FROM (
    SELECT pending.value->>'code' AS code FROM jsonb_array_elements(previous_items) AS pending(value)
    UNION SELECT chosen.value->>'code' AS code FROM jsonb_array_elements(lines) AS chosen(value)
   ) all_codes
  LOOP
   SELECT coalesce(sum((it.value->>'quantity')::integer),0)::integer INTO previous_qty
    FROM jsonb_array_elements(previous_items) it(value)
    WHERE it.value->>'code'=selected_code;
   SELECT coalesce(sum((it.value->>'quantity')::integer),0)::integer INTO new_qty
    FROM jsonb_array_elements(lines) it(value)
    WHERE it.value->>'code'=selected_code;
   IF previous_qty<>new_qty THEN
    any_change:=true;
    IF new_qty<previous_qty THEN any_decrease:=true;
    ELSE any_increase:=true;END IF;
   END IF;
  END LOOP;
  IF NOT any_change AND NOT base_changed THEN RAISE EXCEPTION 'COMMERCIAL_NO_CHANGE';END IF;
  change_kind:=CASE WHEN base_changed THEN 'upgrade'
   WHEN any_decrease THEN 'reduction'
   WHEN any_increase THEN 'increase' ELSE 'additional' END;
  IF any_decrease AND NOT base_changed AND p_activation_preference='immediate'
  THEN RAISE EXCEPTION 'COMMERCIAL_REDUCTION_REQUIRES_NEXT_RENEWAL';END IF;
  IF any_decrease AND NOT base_changed THEN p_activation_preference:='next_renewal';END IF;
 END IF;
 -- Keep quote terms and prior item identities inside the immutable hash.
 lines:=(SELECT jsonb_agg(e.value ORDER BY e.value->>'code')
  FROM jsonb_array_elements(lines) e(value));
 q_hash:=encode(extensions.digest(convert_to(
  p_store::text||'|'||p_actor::text||'|'||p_environment||'|'||p_account||'|'||
  amount::text||'|'||prior_total::text||'|'||previous_revision::text||'|'||
  expiry::text||'|'||change_kind||'|'||p_activation_preference||'|'||
  coalesce(cycle_start::text,'')||'|'||coalesce(cycle_end::text,'')||'|'||
  previous_items::text||'|'||lines::text,'UTF8'),'sha256'),'hex');
 INSERT INTO commercial_private.quotes(
  store_id,actor_id,offer_id,service_code,price_version,environment,account_id,currency,
  cycle,quantity,unit_cents,total_cents,limits,issued_on,expires_on,
  bundle_monthly_cents,bundle_hash,bundle_mode,quoted_revision,
  previous_monthly_cents,previous_items,change_kind,cycle_start,
  cycle_end_exclusive,activation_preference)
 VALUES(p_store,p_actor,base_offer,base_code,base_version,p_environment,p_account,
  'BRL','MONTHLY',1,base_unit,base_unit,base_limits,today,expiry,
  amount::integer,q_hash,bundle_mode,previous_revision,prior_total,
  previous_items,change_kind,cycle_start,cycle_end,p_activation_preference)
 RETURNING id INTO q_id;
 INSERT INTO commercial_private.quote_items(
  quote_id,offer_id,offer_code,price_version,quantity,monthly_unit_cents,
  monthly_line_cents,kind)
 SELECT q_id,(v.value->>'offerId')::uuid,v.value->>'code',v.value->>'version',
  (v.value->>'quantity')::integer,(v.value->>'unitCents')::integer,
  (v.value->>'lineCents')::integer,v.value->>'kind'
 FROM jsonb_array_elements(lines) AS v(value);
 RETURN jsonb_build_object('quoteId',q_id,'quoteHash',
  CASE WHEN change_kind='initial' THEN q_hash ELSE NULL END,
  'monthlyTotalCents',amount,'previousMonthlyCents',prior_total,
  'monthlyDeltaCents',amount-prior_total,'currency','BRL','mode',bundle_mode,
  'changeKind',change_kind,'contractRevision',previous_revision,
  'activationPreference',p_activation_preference,
  'cycleStart',cycle_start,'cycleEndExclusive',cycle_end,
  'financeQuoteRequired',change_kind<>'initial',
  'expiresOn',expiry,'previousItems',previous_items,'items',lines);
END $$;
REVOKE ALL ON FUNCTION public.commercial_quote_bundle(uuid,uuid,text,text,jsonb,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_quote_bundle(uuid,uuid,text,text,jsonb,text) TO service_role;

-- Roberto publishes one immutable financial quotation after the commercial
-- basket. Its hash and allocations are part of the customer's accepted hash.
CREATE FUNCTION commercial_private.accepted_quote_hash(p_quote uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE q commercial_private.quotes%ROWTYPE;
 fq commercial_private.financial_quotes%ROWTYPE;
 allocated bigint;
BEGIN
 SELECT * INTO q FROM commercial_private.quotes WHERE id=p_quote;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_NOT_FOUND';END IF;
 IF q.change_kind='initial' THEN RETURN q.bundle_hash;END IF;
 SELECT * INTO fq FROM commercial_private.financial_quotes WHERE quote_id=q.id;
 IF NOT FOUND OR fq.store_id<>q.store_id OR fq.environment<>q.environment
 OR fq.account_id<>q.account_id OR fq.contract_revision<>q.quoted_revision
 OR fq.previous_cents<>q.previous_monthly_cents OR fq.next_cents<>q.bundle_monthly_cents
 OR fq.renewal_on<>q.cycle_end_exclusive OR fq.cycle_start<>q.cycle_start
 OR fq.mode='pix_proportional' AND q.activation_preference<>'immediate'
 OR fq.mode='next_renewal' AND q.activation_preference<>'next_renewal'
 OR fq.valid_until<=clock_timestamp()
 THEN RAISE EXCEPTION 'COMMERCIAL_FINANCE_QUOTE_REQUIRED';END IF;
 SELECT coalesce(sum(l.allocated_cents),0) INTO allocated
 FROM commercial_private.financial_quote_lines l WHERE l.financial_quote_id=fq.id;
 IF (fq.mode='pix_proportional' AND (allocated<>fq.charge_cents
    OR fq.charge_cents<fq.minimum_cents
    OR NOT EXISTS(SELECT 1 FROM commercial_private.financial_quote_lines l
       WHERE l.financial_quote_id=fq.id)))
 OR (fq.mode<>'pix_proportional' AND fq.charge_cents<>0)
 THEN RAISE EXCEPTION 'COMMERCIAL_FINANCE_ALLOCATION_INVALID';END IF;
 RETURN encode(extensions.digest(convert_to(
   q.bundle_hash||'|'||fq.id::text||'|'||fq.terms_hash||'|'||
   fq.mode||'|'||fq.previous_cents::text||'|'||fq.next_cents::text||'|'||
   fq.proportional_cents::text||'|'||fq.charge_cents::text||'|'||
   fq.activation_on::text||'|'||fq.renewal_on::text||'|'||
   fq.cycle_start::text||'|'||fq.cycle_end_exclusive::text||'|'||
   fq.valid_until::text||'|'||allocated::text,'UTF8'),'sha256'),'hex');
END $$;
REVOKE ALL ON FUNCTION commercial_private.accepted_quote_hash(uuid)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.commercial_quote_details(
 p_store uuid,p_actor uuid,p_quote uuid
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE q commercial_private.quotes%ROWTYPE;
 fq commercial_private.financial_quotes%ROWTYPE;
 final_hash text;
BEGIN
 IF NOT commercial_private.owner_verified(p_store,p_actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_SCOPE' USING errcode='42501';END IF;
 SELECT * INTO q FROM commercial_private.quotes
  WHERE id=p_quote AND store_id=p_store AND actor_id=p_actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_NOT_FOUND';END IF;
 IF q.change_kind='initial' THEN final_hash:=q.bundle_hash;
 ELSE
  SELECT * INTO fq FROM commercial_private.financial_quotes WHERE quote_id=q.id;
  IF NOT FOUND THEN
   RETURN jsonb_build_object('quoteId',q.id,'financeState','awaiting_roberto',
    'quoteHash',null,'previousMonthlyCents',q.previous_monthly_cents,
    'monthlyTotalCents',q.bundle_monthly_cents,
    'contractRevision',q.quoted_revision,'changeKind',q.change_kind,
    'items',(SELECT coalesce(jsonb_agg(to_jsonb(qi) ORDER BY qi.offer_code),'[]'::jsonb)
     FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id));
  END IF;
  final_hash:=commercial_private.accepted_quote_hash(q.id);
 END IF;
 RETURN jsonb_build_object('quoteId',q.id,'quoteHash',final_hash,
  'financeState',CASE WHEN fq.id IS NULL THEN 'initial' ELSE 'ready' END,
  'financialQuoteId',fq.id,'mode',coalesce(fq.mode,'initial'),
  'currentMonthlyCents',q.previous_monthly_cents,
  'nextMonthlyCents',q.bundle_monthly_cents,
  'proportionalCents',fq.proportional_cents,'chargeCents',fq.charge_cents,
  'cycleStart',fq.cycle_start,'cycleEndExclusive',fq.cycle_end_exclusive,
  'activationOn',fq.activation_on,'nextRenewalOn',fq.renewal_on,
  'minimumCents',fq.minimum_cents,'financialValidUntil',fq.valid_until,
  'commercialExpiresOn',q.expires_on,'contractRevision',q.quoted_revision,
  'changeKind',q.change_kind,'consentRequired',true,
  'previousItems',q.previous_items,
  'items',(SELECT coalesce(jsonb_agg(to_jsonb(qi) ORDER BY qi.offer_code),'[]'::jsonb)
   FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id));
END $$;
REVOKE ALL ON FUNCTION public.commercial_quote_details(uuid,uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_quote_details(uuid,uuid,uuid) TO service_role;

-- No payment is created by the commercial acceptance. It seals the reviewed
-- quote + Roberto's finance terms, and reserves a revision in one transaction.
CREATE FUNCTION public.commercial_accept_bundle(
 p_store uuid,p_actor uuid,p_environment text,p_account text,
 p_quote uuid,p_operation uuid,p_expected_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q commercial_private.quotes%ROWTYPE; op commercial_private.operations%ROWTYPE;
 sub public.subscriptions%ROWTYPE; fq commercial_private.financial_quotes%ROWTYPE;
 today date:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
 effective_hash text; due date; code_value text; before_qty integer; after_qty integer;
 before_version text; after_version text; after_unit integer; delta_kind text;
 changes_count integer:=0;
BEGIN
 IF p_quote IS NULL OR p_operation IS NULL
  OR NOT commercial_private.owner_verified(p_store,p_actor)
  OR NOT public.commercial_verify_account(p_environment,p_account)
 THEN RAISE EXCEPTION 'COMMERCIAL_ACCEPT_SCOPE' USING errcode='42501';END IF;
 PERFORM personalized_private.lock_shop(p_store);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store::text,92061206));
 SELECT * INTO q FROM commercial_private.quotes
 WHERE id=p_quote AND store_id=p_store AND actor_id=p_actor
  AND environment=p_environment AND account_id=p_account FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_SCOPE';END IF;
 -- Retrying a confirmed ID is safe even if quote expired meanwhile.
 SELECT * INTO op FROM commercial_private.operations
 WHERE id=p_operation OR quote_id=q.id FOR UPDATE;
 IF FOUND THEN
  IF op.quote_id<>q.id OR op.id<>p_operation OR op.store_id<>p_store
    OR op.actor_id<>p_actor OR op.environment<>p_environment
    OR op.account_id<>p_account OR op.request_fingerprint<>p_expected_hash
  THEN RAISE EXCEPTION 'COMMERCIAL_IDEMPOTENCY_CONFLICT';END IF;
  RETURN jsonb_build_object('operationId',op.id,'subscriptionId',op.contract_id,
   'state',op.state,'monthlyTotalCents',q.bundle_monthly_cents,
   'scheduledFor',op.scheduled_for,'reused',true);
 END IF;
 IF q.expires_on<today THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_EXPIRED';END IF;
 effective_hash:=commercial_private.accepted_quote_hash(q.id);
 IF effective_hash IS DISTINCT FROM p_expected_hash
 THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_TAMPERED';END IF;
 IF (SELECT coalesce(sum(x.monthly_line_cents),0)
    FROM commercial_private.quote_items x WHERE x.quote_id=q.id)<>q.bundle_monthly_cents
 OR (SELECT count(*) FROM commercial_private.quote_items x
    WHERE x.quote_id=q.id AND x.kind='base')<>1
 THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_INCOMPLETE';END IF;
 SELECT * INTO sub FROM public.subscriptions s
 WHERE s.store_id=p_store AND s.kind='plan' FOR UPDATE;
 IF NOT FOUND THEN
  IF q.change_kind<>'initial' OR q.quoted_revision<>0
  THEN RAISE EXCEPTION 'COMMERCIAL_INITIAL_REVISION_INVALID';END IF;
  INSERT INTO public.subscriptions(
   store_id,kind,monthly_cents,provider_environment,status,commercial_target_cents)
  VALUES(p_store,'plan',q.bundle_monthly_cents,p_environment,'pending',q.bundle_monthly_cents)
  RETURNING * INTO sub;
 ELSE
  IF sub.provider_environment<>p_environment OR sub.status='canceled'
   OR sub.commercial_revision<>q.quoted_revision
  THEN RAISE EXCEPTION 'COMMERCIAL_STALE_CONTRACT_REVISION';END IF;
  IF q.change_kind='initial' THEN
   RAISE EXCEPTION 'COMMERCIAL_ACTIVE_SUBSCRIPTION_EXISTS';END IF;
  IF (commercial_private.rights(p_store)->>'allowed')::boolean IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'COMMERCIAL_CONTRACT_NOT_ENTITLED';END IF;
 END IF;
 IF q.change_kind='initial' THEN
  due:=today;
 ELSE
  SELECT * INTO fq FROM commercial_private.financial_quotes
  WHERE quote_id=q.id AND subscription_id=sub.id
   AND store_id=p_store AND environment=p_environment AND account_id=p_account;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_FINANCE_QUOTE_MISSING';END IF;
  IF fq.mode='next_renewal' OR q.change_kind IN ('reduction','cancel_addon')
  THEN due:=fq.renewal_on;
  ELSE due:=fq.activation_on;END IF;
 END IF;
 INSERT INTO commercial_private.operations(
  id,quote_id,store_id,actor_id,environment,account_id,idempotency_key,
  service_code,cycle,request_fingerprint,external_reference,state,contract_id,
  scheduled_for,quoted_revision,valid_until,operation_kind)
 VALUES(p_operation,q.id,p_store,p_actor,p_environment,p_account,p_operation,
  q.service_code,'MONTHLY',effective_hash,'katalu-commercial-'||p_operation::text,
  'reserved',sub.id,due,q.quoted_revision,
  CASE WHEN fq.id IS NULL THEN (q.expires_on+1)::timestamptz
   -- A reviewed quote expires at acceptance, not on payment at NEXT renewal.
   -- Verified provider binding and the future coverage gate activation then.
   WHEN fq.mode='next_renewal' THEN NULL ELSE fq.valid_until END,
  q.change_kind) RETURNING * INTO op;
 FOR code_value IN
  SELECT code FROM (
   SELECT v.value->>'code' code FROM jsonb_array_elements(q.previous_items) v(value)
   UNION SELECT qi.offer_code code FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id
  ) codes
 LOOP
  SELECT coalesce(sum((a.value->>'quantity')::integer),0)::integer,
   max(a.value->>'priceVersion') INTO before_qty,before_version
   FROM jsonb_array_elements(q.previous_items) a(value)
   WHERE a.value->>'code'=code_value;
  SELECT coalesce(sum(x.quantity),0)::integer,max(x.price_version),max(x.monthly_unit_cents)
   INTO after_qty,after_version,after_unit FROM commercial_private.quote_items x
   WHERE x.quote_id=q.id AND x.offer_code=code_value;
  IF before_qty=after_qty AND before_version IS NOT DISTINCT FROM after_version
  THEN CONTINUE;END IF;
  delta_kind:=CASE WHEN after_qty=0 THEN 'remove'
   WHEN before_qty=0 THEN 'add'
   WHEN after_qty>before_qty THEN 'increase'
   WHEN after_qty<before_qty THEN 'reduce' ELSE 'upgrade' END;
  IF EXISTS(SELECT 1 FROM commercial_private.operation_changes d
   JOIN commercial_private.operations o ON o.id=d.operation_id
   WHERE o.contract_id=sub.id AND o.id<>op.id
    AND o.state IN ('reserved','pending','reconciling')
    AND d.offer_code=code_value)
  THEN RAISE EXCEPTION 'COMMERCIAL_PENDING_ITEM_CONFLICT';END IF;
  INSERT INTO commercial_private.operation_changes(
   operation_id,offer_code,change_kind,prior_quantity,next_quantity,
   price_version,unit_cents)
  VALUES(op.id,code_value,delta_kind,before_qty,after_qty,
    CASE WHEN after_qty=0 THEN NULL ELSE after_version END,
    CASE WHEN after_qty=0 THEN NULL ELSE after_unit END);
  changes_count:=changes_count+1;
 END LOOP;
 IF q.change_kind<>'initial' AND changes_count=0
 THEN RAISE EXCEPTION 'COMMERCIAL_NO_EFFECT';END IF;
 IF q.change_kind='initial' AND changes_count<1
 THEN RAISE EXCEPTION 'COMMERCIAL_EMPTY_INITIAL';END IF;
 UPDATE public.subscriptions SET commercial_revision=commercial_revision+1,
  commercial_target_cents=q.bundle_monthly_cents WHERE id=sub.id;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,op.id,'bundle_accepted',jsonb_build_object(
  'quoteId',q.id,'financialQuoteId',fq.id,'monthlyTotalCents',q.bundle_monthly_cents,
  'previousMonthlyCents',q.previous_monthly_cents,'revision',q.quoted_revision,
  'changeKind',q.change_kind,'financeMode',fq.mode,'consentHash',effective_hash));
 RETURN jsonb_build_object('operationId',op.id,'subscriptionId',sub.id,
  'state',op.state,'monthlyTotalCents',q.bundle_monthly_cents,
  'previousMonthlyCents',q.previous_monthly_cents,
  'chargeCents',fq.charge_cents,'financialQuoteId',fq.id,
  'scheduledFor',due,'contractRevision',sub.commercial_revision,
  'reused',false);
END $$;
REVOKE ALL ON FUNCTION public.commercial_accept_bundle(uuid,uuid,text,text,uuid,uuid,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_accept_bundle(uuid,uuid,text,text,uuid,uuid,text)
 TO service_role;

COMMIT;
