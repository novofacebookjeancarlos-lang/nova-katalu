-- Existing authority only: preserve contracted revisions in changes; no data rewrite.
BEGIN;
CREATE OR REPLACE FUNCTION commercial_private.projected_items(shop uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE items jsonb:=coalesce(commercial_private.rights(shop)->'activeItems','[]'::jsonb);
 delta record; q_item record;
BEGIN
 -- Resolve immutable identities for the exact active version, not today's catalog.
 -- Existing offers are immutable and (service_code,price_version) is unique.
 SELECT coalesce(jsonb_agg(e.value||jsonb_build_object('offerId',o.id) ORDER BY e.ordinality),'[]'::jsonb)
 INTO items
 FROM jsonb_array_elements(items) WITH ORDINALITY e(value,ordinality)
 LEFT JOIN commercial_private.offers o ON o.service_code=e.value->>'code'
 AND o.price_version=e.value->>'priceVersion'
 AND o.unit_cents=(e.value->>'monthlyUnitCents')::integer;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(items) e WHERE e->>'offerId' IS NULL)
 THEN RAISE EXCEPTION 'COMMERCIAL_CONTRACT_PRICE_MISSING';END IF;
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

CREATE OR REPLACE FUNCTION public.commercial_quote_bundle(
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
 retained_qty integer; code_qty integer; current_sale boolean;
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
   WHERE o.id=(entry->>'offerId')::uuid
    AND d.kind<>'consumption'
   FOR SHARE OF o,d;
  IF NOT FOUND OR (item.private_store_id IS NOT NULL AND item.private_store_id<>p_store)
   OR item.cycle<>'MONTHLY' OR item.unit_cents<1 OR
   quantity_value>item.max_item_quantity OR item.service_code=ANY(selected)
  THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_NOT_SELLABLE'; END IF;
  -- Historical revision is usable only within the same authorized, paid
  -- contract and only up to its projected quantity. New or increased
  -- quantities require the current enabled revision. A changed revision
  -- for an existing line would silently reprice the whole line, which is
  -- not supported by the single-line-per-code contract.
  SELECT coalesce(sum((e->>'quantity')::integer),0)::integer,
   coalesce(sum((e->>'quantity')::integer) FILTER (WHERE e->>'offerId'=item.id::text
     AND e->>'priceVersion'=item.price_version AND (e->>'monthlyUnitCents')::integer=item.unit_cents),0)::integer
  INTO code_qty,retained_qty FROM jsonb_array_elements(previous_items) e
  WHERE e->>'code'=item.service_code;
  IF code_qty>0 AND code_qty<>retained_qty THEN
   RAISE EXCEPTION 'COMMERCIAL_CONTRACT_PRICE_CHANGE_DENIED';
  END IF;
  IF NOT (state->>'source'='paid' AND retained_qty>=quantity_value) IS TRUE THEN
   SELECT a.sales_enabled AND a.feature_enabled AND o.sellable AND o.feature_enabled AND d.status='available'
   INTO current_sale FROM commercial_private.offer_availability a
   JOIN commercial_private.offers o ON o.id=a.current_offer_id
   JOIN commercial_private.offer_definitions d ON d.code=a.service_code
   WHERE a.service_code=item.service_code AND a.current_offer_id=item.id
   FOR SHARE OF a;
   IF current_sale IS DISTINCT FROM true THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_NOT_SELLABLE';END IF;
  END IF;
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

REVOKE ALL ON FUNCTION commercial_private.projected_items(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commercial_quote_bundle(uuid,uuid,text,text,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_quote_bundle(uuid,uuid,text,text,jsonb,text) TO service_role;
COMMIT;
