-- Same Adão activation function and trigger, with grouped renewal provenance.
BEGIN;
CREATE OR REPLACE FUNCTION commercial_private.apply_verified_bundle_observation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j billing_private.jobs%ROWTYPE;
 b commercial_private.operation_payment_bindings%ROWTYPE;
 op commercial_private.operations%ROWTYPE;
 q commercial_private.quotes%ROWTYPE;
 fq commercial_private.financial_quotes%ROWTYPE;
 c commercial_private.coverage%ROWTYPE;
 f commercial_private.financial_observations%ROWTYPE;
 s public.subscriptions%ROWTYPE;
 line record; old_row record; group_ops uuid[]; group_op uuid; inserted_id uuid; effective_qty integer;
 active_quantity integer; existing_sum bigint; allocated_sum bigint;
 today date:=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF NEW.contract_id IS NULL OR NEW.result<>'applied'
 THEN RETURN NEW;END IF;
 SELECT * INTO j FROM billing_private.jobs WHERE id=NEW.job_id AND kind='payment';
 IF NOT FOUND THEN RETURN NEW;END IF;
 SELECT * INTO b FROM commercial_private.operation_payment_bindings pb
 WHERE pb.provider_payment_id=NEW.payment_id
   AND pb.subscription_id=NEW.contract_id AND pb.environment=j.environment
   AND pb.account_id=j.account_id::text
 FOR UPDATE;
 IF NOT FOUND OR b.non_entitling THEN RETURN NEW;END IF;
 PERFORM personalized_private.lock_shop(b.store_id);
 SELECT * INTO s FROM public.subscriptions
 WHERE id=b.subscription_id AND store_id=b.store_id AND kind='plan'
  AND provider_environment=b.environment FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_PROVIDER_BINDING_SCOPE';END IF;
 IF b.charge_cents<>NEW.amount_cents OR NEW.original_amount_cents<>b.charge_cents
  OR b.coverage_from<>NEW.due_on
  OR NOT EXISTS(SELECT 1 FROM billing_private.accounts ba
   WHERE ba.environment=b.environment AND ba.account_id::text=b.account_id)
 THEN RAISE EXCEPTION 'COMMERCIAL_PAYMENT_BINDING_MISMATCH';END IF;

 -- A refund or dispute changes Roberto's latest source projection. Do not
 -- delete previously acquired rows; item_paid_at invalidates ONLY rows from
 -- the affected charge and retains independent paid items.
 IF NEW.provider_status NOT IN ('CONFIRMED','RECEIVED') OR
  coalesce(NEW.refund_done_cents,0)<>0
 THEN RETURN NEW;END IF;
 SELECT * INTO c FROM commercial_private.coverage cv
 WHERE cv.contract_id=s.id AND cv.store_id=s.store_id AND
  cv.environment=b.environment AND cv.account_id=b.account_id
  AND cv.charge_id=b.provider_payment_id
  AND cv.start_on=b.coverage_from AND cv.end_exclusive=b.coverage_until_exclusive;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_VERIFIED_COVERAGE_MISSING';END IF;
 SELECT * INTO f FROM commercial_private.financial_observations fo
 WHERE fo.coverage_id=c.id AND fo.source_job_id=NEW.job_id
  AND fo.provider_revision=NEW.observation_sequence
  AND fo.state='confirmed' AND fo.disposition='retain';
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_VERIFIED_OBSERVATION_MISSING';END IF;

 IF b.operation_id IS NOT NULL THEN
  SELECT * INTO op FROM commercial_private.operations po
  WHERE po.id=b.operation_id AND po.quote_id=b.quote_id
   AND po.contract_id=s.id AND po.store_id=s.store_id
   AND po.environment=b.environment AND po.account_id=b.account_id
   AND po.state IN ('reserved','pending','reconciling')
  FOR UPDATE;
  -- A replayed observation must not create a second set of rights.
  IF NOT FOUND THEN RETURN NEW;END IF;
  SELECT * INTO q FROM commercial_private.quotes qq
  WHERE qq.id=op.quote_id AND qq.store_id=s.store_id
   AND qq.environment=b.environment AND qq.account_id=b.account_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_QUOTE_BINDING_MISMATCH';END IF;
  IF (op.operation_kind='initial' AND op.request_fingerprint<>q.bundle_hash)
   OR (op.operation_kind<>'initial' AND (
     length(op.request_fingerprint)<>64 OR b.financial_quote_id IS NULL
     OR NOT EXISTS(SELECT 1 FROM commercial_private.financial_quotes fx
       WHERE fx.id=b.financial_quote_id AND fx.quote_id=q.id)))
   OR op.quoted_revision<>q.quoted_revision
   OR op.operation_kind<>q.change_kind
  THEN RAISE EXCEPTION 'COMMERCIAL_OPERATION_MUTATED';END IF;
  IF (op.valid_until IS NOT NULL AND NEW.observed_at>op.valid_until)
    OR today>=b.coverage_until_exclusive
  THEN
   -- A delayed finance event MUST remain in Roberto's append-only record,
   -- while NO commercial right is applied. His reconciliation/refund path
   -- sees a terminal failed commercial operation with exact payment proof.
   UPDATE commercial_private.operations
    SET state='failed',updated_at=clock_timestamp() WHERE id=op.id;
   INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
   VALUES(s.store_id,op.id,'late_payment_review',
    jsonb_build_object('paymentId',NEW.payment_id,'sourceJobId',NEW.job_id,
     'observedAt',NEW.observed_at,'acceptedUntil',op.valid_until));
   RETURN NEW;
  END IF;
 END IF;

 IF b.kind='initial' THEN
  IF op.id IS NULL OR op.operation_kind<>'initial'
   OR q.bundle_monthly_cents<>b.charge_cents
   OR (SELECT count(*) FROM commercial_private.subscription_items i
    WHERE i.subscription_id=s.id)>0
  THEN RAISE EXCEPTION 'COMMERCIAL_INITIAL_BINDING_INVALID';END IF;
  IF (SELECT coalesce(sum(qi.monthly_line_cents),0)
    FROM commercial_private.quote_items qi WHERE qi.quote_id=q.id)<>b.charge_cents
  THEN RAISE EXCEPTION 'COMMERCIAL_INITIAL_ALLOCATION_MISMATCH';END IF;
  FOR line IN SELECT * FROM commercial_private.quote_items qi
   WHERE qi.quote_id=q.id ORDER BY qi.offer_code
  LOOP
   INSERT INTO commercial_private.subscription_items(
    subscription_id,store_id,offer_id,offer_code,price_version,quantity,
    monthly_unit_cents,monthly_line_cents,starts_on,source_operation_id,source_job_id)
   VALUES(s.id,s.store_id,line.offer_id,line.offer_code,line.price_version,
    line.quantity,line.monthly_unit_cents,line.monthly_line_cents,
    b.coverage_from,op.id,NEW.job_id) RETURNING id INTO inserted_id;
   INSERT INTO commercial_private.item_coverage(
    subscription_item_id,coverage_id,source_job_id,operation_id,allocated_cents)
   VALUES(inserted_id,c.id,NEW.job_id,op.id,line.monthly_line_cents);
  END LOOP;
  UPDATE public.subscriptions
   SET monthly_cents=q.bundle_monthly_cents,
     commercial_target_cents=q.bundle_monthly_cents
   WHERE id=s.id;
  UPDATE commercial_private.grants SET revoked_at=clock_timestamp()
   WHERE store_id=s.store_id AND kind IN ('trial','courtesy') AND revoked_at IS NULL;
 ELSIF b.kind='proportional' THEN
  IF op.id IS NULL OR op.operation_kind NOT IN ('additional','increase','upgrade')
  THEN RAISE EXCEPTION 'COMMERCIAL_PRORATA_OPERATION_INVALID';END IF;
  SELECT * INTO fq FROM commercial_private.financial_quotes x
  WHERE x.id=b.financial_quote_id AND x.quote_id=q.id
   AND x.subscription_id=s.id AND x.store_id=s.store_id
   AND x.environment=b.environment AND x.account_id=b.account_id
   AND x.mode='pix_proportional' AND x.charge_cents=b.charge_cents
   AND x.activation_on=b.coverage_from
   AND x.renewal_on=b.coverage_until_exclusive;
  IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_PRORATA_TERMS_UNVERIFIED';END IF;
  SELECT coalesce(sum(fl.allocated_cents),0) INTO allocated_sum
  FROM commercial_private.financial_quote_lines fl WHERE fl.financial_quote_id=fq.id;
  IF allocated_sum<>b.charge_cents THEN RAISE EXCEPTION 'COMMERCIAL_PRORATA_ALLOCATION_MISMATCH';END IF;
  IF EXISTS(SELECT 1 FROM commercial_private.operation_changes delta
   WHERE delta.operation_id=op.id AND delta.change_kind IN ('reduce','remove')
    AND op.operation_kind<>'upgrade')
  THEN RAISE EXCEPTION 'COMMERCIAL_UNPAID_REDUCTION_NOT_IMMEDIATE';END IF;
  FOR line IN
   SELECT delta.*,qi.offer_id,qi.price_version AS new_version,
    qi.monthly_unit_cents AS new_unit,fl.allocated_cents AS paid_line
   FROM commercial_private.operation_changes delta
   JOIN commercial_private.quote_items qi
     ON qi.quote_id=q.id AND qi.offer_code=delta.offer_code
   JOIN commercial_private.financial_quote_lines fl
     ON fl.financial_quote_id=fq.id AND fl.offer_code=delta.offer_code
   WHERE delta.operation_id=op.id AND delta.change_kind IN ('add','increase','upgrade')
   ORDER BY delta.offer_code
  LOOP
   effective_qty:=CASE WHEN line.change_kind='increase'
     THEN line.next_quantity-line.prior_quantity ELSE line.next_quantity END;
   IF effective_qty<=0 THEN RAISE EXCEPTION 'COMMERCIAL_PRORATA_DELTA_INVALID';END IF;
   INSERT INTO commercial_private.subscription_items(
    subscription_id,store_id,offer_id,offer_code,price_version,quantity,
    monthly_unit_cents,monthly_line_cents,starts_on,source_operation_id,source_job_id)
   VALUES(s.id,s.store_id,line.offer_id,line.offer_code,line.new_version,
    effective_qty,line.new_unit,effective_qty*line.new_unit,
    b.coverage_from,op.id,NEW.job_id) RETURNING id INTO inserted_id;
   INSERT INTO commercial_private.item_coverage(
    subscription_item_id,coverage_id,source_job_id,operation_id,allocated_cents)
   VALUES(inserted_id,c.id,NEW.job_id,op.id,line.paid_line);
  END LOOP;
  IF NOT EXISTS(SELECT 1 FROM commercial_private.item_coverage ic
   WHERE ic.coverage_id=c.id AND ic.operation_id=op.id)
  THEN RAISE EXCEPTION 'COMMERCIAL_PRORATA_EMPTY_DELTA';END IF;
  IF (SELECT sum(ic.allocated_cents) FROM commercial_private.item_coverage ic
   WHERE ic.coverage_id=c.id AND ic.operation_id=op.id)<>b.charge_cents
  THEN RAISE EXCEPTION 'COMMERCIAL_PRORATA_ITEM_ALLOCATION_MISMATCH';END IF;
 ELSIF b.kind='renewal' THEN
  SELECT coalesce(array_agg(g.operation_id),'{}'::uuid[]) INTO group_ops
   FROM commercial_private.renewal_binding_operations g WHERE g.binding_id=b.id;
  -- On replay, coverage is already committed; never create new items.
  IF EXISTS(SELECT 1 FROM commercial_private.item_coverage ic WHERE ic.coverage_id=c.id) THEN RETURN NEW;END IF;
  IF b.operation_id IS NOT NULL THEN RAISE EXCEPTION 'COMMERCIAL_LEGACY_RENEWAL_BINDING';END IF;
  IF cardinality(group_ops)>0 THEN
   IF group_ops @> ARRAY(SELECT billing_private.scheduled_operations(s.id,b.environment,b.account_id::uuid,b.coverage_from))
    AND group_ops <@ ARRAY(SELECT billing_private.scheduled_operations(s.id,b.environment,b.account_id::uuid,b.coverage_from)) THEN NULL;
   ELSE RAISE EXCEPTION 'COMMERCIAL_RENEWAL_GROUP_CHANGED';END IF;
   -- Materialize the group plan before closing old lots. Same shop lock and
   -- transaction as verified payment. Each new lot retains its operation ID.
   FOR line IN SELECT * FROM billing_private.renewal_lines(s.id,b.environment,b.account_id::uuid,b.coverage_from)
   LOOP
    IF line.item_id IS NOT NULL THEN
     IF NOT EXISTS(SELECT 1 FROM commercial_private.payment_binding_lines l WHERE l.binding_id=b.id
        AND l.subscription_item_id=line.item_id AND l.allocated_cents=line.line_cents)
     THEN RAISE EXCEPTION 'COMMERCIAL_RENEWAL_LINE_CHANGED';END IF;
     inserted_id:=line.item_id;
    ELSE
     INSERT INTO commercial_private.subscription_items(subscription_id,store_id,offer_id,offer_code,price_version,quantity,
      monthly_unit_cents,monthly_line_cents,starts_on,source_operation_id,source_job_id)
     VALUES(s.id,s.store_id,line.offer_id,line.offer_code,line.price_version,line.quantity,line.unit_cents,
      line.line_cents,b.coverage_from,line.operation_id,NEW.job_id) RETURNING id INTO inserted_id;
    END IF;
    INSERT INTO commercial_private.item_coverage(subscription_item_id,coverage_id,source_job_id,operation_id,allocated_cents)
     VALUES(inserted_id,c.id,NEW.job_id,line.operation_id,line.line_cents);
   END LOOP;
   UPDATE commercial_private.subscription_items si SET ends_on=b.coverage_from
    WHERE si.subscription_id=s.id AND si.store_id=s.store_id AND si.starts_on<b.coverage_from
    AND (si.ends_on IS NULL OR si.ends_on>b.coverage_from)
    AND EXISTS(SELECT 1 FROM commercial_private.operation_changes d WHERE d.operation_id=ANY(group_ops) AND d.offer_code=si.offer_code);
   FOREACH group_op IN ARRAY group_ops LOOP
    UPDATE commercial_private.operations SET state='confirmed',updated_at=clock_timestamp() WHERE id=group_op;
    INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
    VALUES(s.store_id,group_op,'commercial_items_activated',jsonb_build_object('sourceJobId',NEW.job_id,'paymentId',NEW.payment_id,
     'kind','renewal','coverageFrom',b.coverage_from,'coverageUntil',b.coverage_until_exclusive));
   END LOOP;
   UPDATE public.subscriptions SET monthly_cents=b.charge_cents,commercial_target_cents=b.charge_cents WHERE id=s.id;
  ELSE
   IF EXISTS(SELECT 1 FROM commercial_private.subscription_items si WHERE si.subscription_id=s.id AND si.store_id=s.store_id
    AND commercial_private.item_paid_at(si.id,b.coverage_from-1)
    AND NOT EXISTS(SELECT 1 FROM commercial_private.payment_binding_lines l WHERE l.binding_id=b.id AND l.subscription_item_id=si.id))
   THEN RAISE EXCEPTION 'COMMERCIAL_RENEWAL_INCOMPLETE';END IF;
   INSERT INTO commercial_private.item_coverage(subscription_item_id,coverage_id,source_job_id,operation_id,allocated_cents)
    SELECT l.subscription_item_id,c.id,NEW.job_id,NULL,l.allocated_cents
    FROM commercial_private.payment_binding_lines l JOIN commercial_private.subscription_items si ON si.id=l.subscription_item_id
    WHERE l.binding_id=b.id AND si.subscription_id=s.id AND si.store_id=s.store_id;
  END IF;
  IF (SELECT coalesce(sum(ic.allocated_cents),0) FROM commercial_private.item_coverage ic WHERE ic.coverage_id=c.id)<>b.charge_cents
  THEN RAISE EXCEPTION 'COMMERCIAL_SCHEDULED_RENEWAL_TOTAL_MISMATCH';END IF;
 ELSE RAISE EXCEPTION 'COMMERCIAL_UNKNOWN_FINANCIAL_BINDING';END IF;

 IF op.id IS NOT NULL THEN
  UPDATE commercial_private.operations SET state='confirmed',
   updated_at=clock_timestamp() WHERE id=op.id;
  INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
  VALUES(s.store_id,op.id,'commercial_items_activated',
   jsonb_build_object('sourceJobId',NEW.job_id,'paymentId',NEW.payment_id,
    'kind',b.kind,'coverageFrom',b.coverage_from,'coverageUntil',b.coverage_until_exclusive));
 END IF;
 RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION commercial_private.apply_verified_bundle_observation() FROM PUBLIC,anon,authenticated,service_role;

-- Same rights authority: no courtesy fallback after a confirmed cancellation cutoff.
CREATE OR REPLACE FUNCTION commercial_private.rights(shop uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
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
END $$;

REVOKE ALL ON FUNCTION commercial_private.rights(uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
