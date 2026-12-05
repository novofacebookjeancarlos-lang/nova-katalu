-- Eva integration: one commercial capability, existing prepaid wallet, no new price or authority.
BEGIN;
SET LOCAL lock_timeout='5s';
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
 -- Consumption is a Control-enabled capability, not an invoice item or balance.
 IF source_value='paid' AND EXISTS(
  SELECT 1 FROM commercial_private.offer_definitions d
  WHERE d.code='service.ai.usage' AND d.kind='consumption' AND d.service_key='ai_usage'
   AND d.status='available' AND (d.private_store_id IS NULL OR d.private_store_id=shop)
   AND d.sales_mode IN ('any',mode_value)
   AND NOT EXISTS(SELECT 1 FROM unnest(d.dependencies) dep WHERE NOT(dep=ANY(active_codes)))
 ) THEN services:=array_append(services,'ai_usage'); END IF;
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
CREATE OR REPLACE FUNCTION ai_private.merchant_access(shop uuid,actor uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE rights jsonb;
BEGIN
 IF NOT commercial_private.owner_verified(shop,actor) THEN RETURN false; END IF;
 rights:=commercial_private.rights(shop);
 RETURN coalesce((rights->>'allowed')::boolean,false)
   AND rights->>'source'='paid' AND coalesce(rights->'services' ? 'ai_usage',false);
END $$;
REVOKE ALL ON FUNCTION ai_private.merchant_access(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.ai_prepare_topup(shop uuid,actor uuid,cents integer,environment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg public.ai_config%ROWTYPE; sub public.subscriptions%ROWTYPE; rec public.ai_topups%ROWTYPE; rights jsonb;
BEGIN
 PERFORM personalized_private.lock_shop(shop);
 rights:=commercial_private.rights(shop);
 IF NOT ai_private.merchant_access(shop,actor) OR rights->>'allowed' IS DISTINCT FROM 'true'
 OR rights->>'source' IS DISTINCT FROM 'paid' THEN RAISE EXCEPTION 'AI_ACCESS';END IF;
 SELECT * INTO cfg FROM public.ai_config WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT cfg.enabled OR NOT cfg.paid_enabled OR NOT cfg.topups_enabled OR NOT cfg.metered_enabled THEN RAISE EXCEPTION 'AI_DISABLED';END IF;
 IF cfg.pilot_only AND NOT EXISTS(SELECT 1 FROM public.ai_pilot_stores WHERE store_id=shop) THEN RAISE EXCEPTION 'AI_DISABLED';END IF;
 IF cents IS NULL OR cents<greatest(500,cfg.minimum_topup_cents) OR cents>100000 THEN RAISE EXCEPTION 'AI_AMOUNT';END IF;
 SELECT * INTO sub FROM public.subscriptions s WHERE s.store_id=shop AND s.kind='plan' AND s.provider_environment=$4 FOR UPDATE;
 IF NOT FOUND OR sub.customer_ref IS NULL OR sub.customer_ref !~ '^cus_[a-zA-Z0-9_]+$'
 OR NOT EXISTS(SELECT 1 FROM billing_private.accounts a JOIN public.platform_billing_environment e ON e.singleton AND e.environment=a.environment
  WHERE a.environment=$4 AND (a.environment<>'production' OR a.production_sales_approved)) THEN RAISE EXCEPTION 'AI_CUSTOMER';END IF;
 IF EXISTS(SELECT 1 FROM public.ai_wallets WHERE store_id=shop AND blocked_at IS NOT NULL) THEN RAISE EXCEPTION 'AI_WALLET_REVIEW';END IF;
 SELECT * INTO rec FROM public.ai_topups WHERE store_id=shop AND state IN ('creating','pending');
 IF FOUND THEN
  IF rec.amount_cents<>cents OR rec.provider_environment<>$4 OR rec.customer_ref<>sub.customer_ref THEN RAISE EXCEPTION 'AI_RECONCILE';END IF;
  RETURN to_jsonb(rec);
 END IF;
 INSERT INTO public.ai_topups(store_id,amount_cents,customer_ref,provider_environment) VALUES(shop,cents,sub.customer_ref,$4) RETURNING * INTO rec;
 RETURN to_jsonb(rec);
END $$;
REVOKE ALL ON FUNCTION public.ai_prepare_topup(uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_prepare_topup(uuid,uuid,integer,text) TO service_role;

CREATE OR REPLACE FUNCTION public.commercial_catalog(shop uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'code',d.code,'name',d.display_name,'kind',d.kind,'mode',d.sales_mode,
  'products',d.product_units,'photosPerProduct',d.photo_units,
  'service',d.service_key,'dependencies',to_jsonb(d.dependencies),
  'maxQuantity',d.max_item_quantity,'private',d.private_store_id IS NOT NULL,
  'offerId',o.id,'version',o.price_version,'monthlyUnitCents',o.unit_cents,
  'state',case WHEN d.kind='consumption' AND d.status='available' THEN 'available'
    WHEN d.status='available' AND a.sales_enabled AND a.feature_enabled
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

COMMIT;
