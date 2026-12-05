-- Control is the only pricing publisher; Miguel owns UI, Adão owns these RPCs.
-- No field in a browser or .env file can authorize an unpublished offer/price.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE FUNCTION public.commercial_control_catalog(actor uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE rows jsonb;
BEGIN
 IF NOT commercial_private.control_verified(actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_CONTROL_DENIED' USING errcode='42501';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
  'code',d.code,'name',d.display_name,'kind',d.kind,'mode',d.sales_mode,
  'products',d.product_units,'photosPerProduct',d.photo_units,
  'service',d.service_key,'dependencies',d.dependencies,
  'maxQuantity',d.max_item_quantity,'privateStoreId',d.private_store_id,
  'status',d.status,'publishedOfferId',a.current_offer_id,
  'publishedVersion',o.price_version,'monthlyUnitCents',o.unit_cents,
  'salesEnabled',coalesce(a.sales_enabled,false),
  'featureEnabled',coalesce(a.feature_enabled,false)
 ) ORDER BY d.code),'[]'::jsonb) INTO rows
 FROM commercial_private.offer_definitions d
 LEFT JOIN commercial_private.offer_availability a ON a.service_code=d.code
 LEFT JOIN commercial_private.offers o ON o.id=a.current_offer_id;
 RETURN rows;
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_catalog(uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_control_catalog(uuid) TO service_role;

CREATE FUNCTION public.commercial_control_define_offer(
 p_actor uuid,p_code text,p_name text,p_kind text,p_mode text,p_products integer,
 p_photos integer,p_service text,p_dependencies text[],p_max_quantity integer,
 p_private_store uuid,p_status text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old commercial_private.offer_definitions%ROWTYPE;
BEGIN
 IF NOT commercial_private.control_verified(p_actor) THEN
  RAISE EXCEPTION 'COMMERCIAL_CONTROL_DENIED' USING errcode='42501';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_code,92061209));
 SELECT * INTO old FROM commercial_private.offer_definitions WHERE code=p_code FOR UPDATE;
 IF FOUND AND EXISTS(SELECT 1 FROM commercial_private.offers o WHERE o.service_code=old.code)
 AND (old.kind IS DISTINCT FROM p_kind OR old.sales_mode IS DISTINCT FROM p_mode
  OR old.product_units IS DISTINCT FROM p_products OR old.photo_units IS DISTINCT FROM p_photos
  OR old.service_key IS DISTINCT FROM p_service
  OR old.dependencies IS DISTINCT FROM p_dependencies
  OR old.max_item_quantity IS DISTINCT FROM p_max_quantity
  OR old.private_store_id IS DISTINCT FROM p_private_store)
 THEN RAISE EXCEPTION 'COMMERCIAL_DEFINITION_FROZEN';END IF;
 INSERT INTO commercial_private.offer_definitions(
  code,display_name,kind,sales_mode,product_units,photo_units,service_key,
  dependencies,max_item_quantity,private_store_id,status,edited_by)
 VALUES(p_code,p_name,p_kind,p_mode,p_products,p_photos,p_service,
  p_dependencies,p_max_quantity,p_private_store,p_status,p_actor)
 ON CONFLICT(code) DO UPDATE SET display_name=excluded.display_name,
  status=excluded.status,edited_by=excluded.edited_by,updated_at=now(),
  kind=excluded.kind,sales_mode=excluded.sales_mode,
  product_units=excluded.product_units,photo_units=excluded.photo_units,
  service_key=excluded.service_key,dependencies=excluded.dependencies,
  max_item_quantity=excluded.max_item_quantity,
  private_store_id=excluded.private_store_id;
 RETURN p_code;
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_define_offer(
 uuid,text,text,text,text,integer,integer,text,text[],integer,uuid,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_control_define_offer(
 uuid,text,text,text,text,integer,integer,text,text[],integer,uuid,text)
 TO service_role;

-- Every price/version is immutable. Revisions are explicit, and publishing
-- never edits an old quote or contracted item's accepted unit price.
CREATE FUNCTION public.commercial_control_publish_price(
 p_actor uuid,p_code text,p_version text,p_monthly_cents integer,
 p_enable_sales boolean,p_enable_feature boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d commercial_private.offer_definitions%ROWTYPE;
 existing commercial_private.offers%ROWTYPE; new_offer uuid;
BEGIN
 IF NOT commercial_private.control_verified(p_actor) THEN
  RAISE EXCEPTION 'COMMERCIAL_CONTROL_DENIED' USING errcode='42501';END IF;
 IF p_version IS NULL OR length(p_version) NOT BETWEEN 1 AND 80
 OR p_monthly_cents IS NULL OR p_monthly_cents NOT BETWEEN 1 AND 2147483647
 OR p_enable_sales IS NULL OR p_enable_feature IS NULL
 OR (p_enable_sales AND NOT p_enable_feature)
 THEN RAISE EXCEPTION 'COMMERCIAL_PRICE_INVALID';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_code,92061209));
 SELECT * INTO d FROM commercial_private.offer_definitions WHERE code=p_code FOR UPDATE;
 IF NOT FOUND OR d.status<>'available' OR d.kind='consumption'
 THEN RAISE EXCEPTION 'COMMERCIAL_OFFER_NOT_PUBLISHABLE';END IF;
 SELECT * INTO existing FROM commercial_private.offers o
 WHERE o.service_code=p_code AND o.price_version=p_version;
 IF FOUND AND existing.unit_cents<>p_monthly_cents
 THEN RAISE EXCEPTION 'COMMERCIAL_PRICE_VERSION_CONFLICT';END IF;
 IF FOUND THEN new_offer:=existing.id;
 ELSE
  INSERT INTO commercial_private.offers(
   service_code,price_version,label,currency,cycle,unit_cents,
   min_quantity,max_quantity,limits,sellable,feature_enabled)
  VALUES(p_code,p_version,d.display_name,'BRL','MONTHLY',p_monthly_cents,
   1,1,jsonb_build_object('products',d.product_units,'photos_per_product',d.photo_units),
   true,true)
  RETURNING id INTO new_offer;
 END IF;
 INSERT INTO commercial_private.offer_availability(
  service_code,current_offer_id,sales_enabled,feature_enabled)
 VALUES(p_code,new_offer,p_enable_sales,p_enable_feature)
 ON CONFLICT(service_code) DO UPDATE
  SET current_offer_id=excluded.current_offer_id,
   sales_enabled=excluded.sales_enabled,feature_enabled=excluded.feature_enabled,
   updated_at=now();
 RETURN new_offer;
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_publish_price(
 uuid,text,text,integer,boolean,boolean)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_control_publish_price(
 uuid,text,text,integer,boolean,boolean) TO service_role;

CREATE FUNCTION public.commercial_control_availability(
 p_actor uuid,p_code text,p_sales boolean,p_feature boolean
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT commercial_private.control_verified(p_actor)
  OR p_sales IS NULL OR p_feature IS NULL OR (p_sales AND NOT p_feature)
 THEN RAISE EXCEPTION 'COMMERCIAL_CONTROL_DENIED' USING errcode='42501';END IF;
 UPDATE commercial_private.offer_availability a
  SET sales_enabled=p_sales,feature_enabled=p_feature,updated_at=now()
 FROM commercial_private.offer_definitions d WHERE a.service_code=p_code
  AND d.code=a.service_code AND d.status='available';
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_AVAILABILITY_UNDEFINED';END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_availability(uuid,text,boolean,boolean)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_control_availability(uuid,text,boolean,boolean)
 TO service_role;

-- Explicit free grants use immutable quote terms; require an accepted operation
-- and evidence of the administrative decision, without recording a fictitious invoice.
CREATE FUNCTION public.commercial_control_grant(
 p_actor uuid,p_store uuid,p_quote uuid,p_kind text,
 p_starts_on date,p_ends_exclusive date,p_reason text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE op commercial_private.operations%ROWTYPE; result uuid;
 today date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF NOT commercial_private.control_verified(p_actor)
  OR p_kind NOT IN ('trial','courtesy','lifetime')
  OR p_starts_on IS NULL OR p_starts_on>today+365
  OR (p_kind<>'lifetime' AND (p_ends_exclusive IS NULL OR p_ends_exclusive<=p_starts_on))
  OR (p_kind='trial' AND (
   p_ends_exclusive IS DISTINCT FROM p_starts_on+30
   OR EXISTS(SELECT 1 FROM commercial_private.grants g
     WHERE g.store_id=p_store AND g.kind='trial')
   OR EXISTS(SELECT 1 FROM public.billing_charges c WHERE c.store_id=p_store)))
  OR coalesce(length(trim(p_reason)),0) NOT BETWEEN 8 AND 240
 THEN RAISE EXCEPTION 'COMMERCIAL_GRANT_DENIED' USING errcode='42501';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store::text,92061210));
 SELECT * INTO op FROM commercial_private.operations
 WHERE quote_id=p_quote AND store_id=p_store
 ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_GRANT_QUOTE_REQUIRED';END IF;
 INSERT INTO commercial_private.grants(
  subscription_id,store_id,quote_id,kind,valid_from,valid_until_exclusive,
  granted_by,audit_reference)
 VALUES(op.contract_id,p_store,p_quote,p_kind,p_starts_on,p_ends_exclusive,p_actor,p_reason)
 RETURNING id INTO result;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,op.id,'grant_created',
  jsonb_build_object('grantId',result,'kind',p_kind,'until',p_ends_exclusive,'reason',p_reason));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_grant(
 uuid,uuid,uuid,text,date,date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_control_grant(
 uuid,uuid,uuid,text,date,date,text) TO service_role;

CREATE FUNCTION public.commercial_control_revoke_grant(
 p_actor uuid,p_store uuid,p_grant uuid,p_reason text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item commercial_private.grants%ROWTYPE;
BEGIN
 IF NOT commercial_private.control_verified(p_actor) OR
  coalesce(length(trim(p_reason)),0) NOT BETWEEN 8 AND 240
 THEN RAISE EXCEPTION 'COMMERCIAL_CONTROL_DENIED' USING errcode='42501';END IF;
 SELECT * INTO item FROM commercial_private.grants WHERE id=p_grant
  AND store_id=p_store FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_GRANT_NOT_FOUND';END IF;
 IF item.revoked_at IS NOT NULL THEN RETURN false;END IF;
 UPDATE commercial_private.grants SET revoked_at=now() WHERE id=item.id;
 INSERT INTO commercial_private.audit(store_id,event_type,details)
 VALUES(p_store,'grant_revoked',jsonb_build_object(
   'grantId',p_grant,'actor',p_actor,'reason',p_reason));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_revoke_grant(
 uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_control_revoke_grant(
 uuid,uuid,uuid,text) TO service_role;

-- First 30-day trial is a real, auditable grant without a fake invoice.
-- A merchant cannot grant themself another trial after a payment/refund or
-- after any previous trial/courtesy/lifetime grant. Email and ownership checked.
CREATE FUNCTION public.commercial_start_trial(
 p_store uuid,p_actor uuid,p_operation uuid,p_consent boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
 SELECT * INTO trial_row FROM commercial_private.grants
 WHERE store_id=p_store AND subscription_id=o.contract_id
  AND quote_id=q.id AND kind='trial' AND revoked_at IS NULL;
 IF FOUND THEN
  RETURN jsonb_build_object('trialId',trial_row.id,'startsOn',trial_row.valid_from,
   'endsExclusive',trial_row.valid_until_exclusive,'reused',true,'paid',false);
 END IF;
 IF o.state<>'reserved' OR q.expires_on<today
  OR EXISTS(SELECT 1 FROM commercial_private.grants WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM public.billing_charges WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM public.personalized_trials WHERE store_id=p_store)
  OR EXISTS(SELECT 1 FROM commercial_private.coverage WHERE store_id=p_store)
 THEN RAISE EXCEPTION 'COMMERCIAL_TRIAL_NOT_ELIGIBLE' USING errcode='42501';END IF;
 INSERT INTO commercial_private.grants(
  subscription_id,store_id,quote_id,kind,valid_from,valid_until_exclusive,
  granted_by,audit_reference)
 VALUES(o.contract_id,p_store,q.id,'trial',today,today+30,p_actor,
  'self-serve-30-days:merchant-consent:'||p_operation::text)
 RETURNING * INTO trial_row;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,o.id,'trial_self_service',
  jsonb_build_object('grantId',trial_row.id,'startsOn',today,
   'endsExclusive',today+30,'actor',p_actor,'noPayment',true));
 RETURN jsonb_build_object('trialId',trial_row.id,'startsOn',trial_row.valid_from,
   'endsExclusive',trial_row.valid_until_exclusive,'reused',false,'paid',false);
END $$;
REVOKE ALL ON FUNCTION public.commercial_start_trial(uuid,uuid,uuid,boolean)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_start_trial(uuid,uuid,uuid,boolean)
 TO service_role;

-- Cancellation request is recorded once and handed to Roberto. It never
-- directly cancels Asaas or removes already paid entitlement.
CREATE UNIQUE INDEX commercial_audit_cancel_operation_once
 ON commercial_private.audit(store_id,operation_id,event_type)
 WHERE operation_id IS NOT NULL AND event_type='cancellation_requested';
CREATE FUNCTION public.commercial_request_cancellation(
 p_store uuid,p_actor uuid,p_operation uuid,p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE subscription public.subscriptions%ROWTYPE;
BEGIN
 IF p_operation IS NULL OR NOT commercial_private.owner_verified(p_store,p_actor)
  OR coalesce(length(trim(p_reason)),0) NOT BETWEEN 8 AND 240
 THEN RAISE EXCEPTION 'COMMERCIAL_CANCEL_DENIED' USING errcode='42501';END IF;
 SELECT * INTO subscription FROM public.subscriptions
 WHERE store_id=p_store AND kind='plan' FOR UPDATE;
 IF NOT FOUND OR subscription.status='canceled'
 THEN RAISE EXCEPTION 'COMMERCIAL_CANCEL_UNAVAILABLE';END IF;
 INSERT INTO commercial_private.audit(store_id,operation_id,event_type,details)
 VALUES(p_store,p_operation,'cancellation_requested',
   jsonb_build_object('subscriptionId',subscription.id,'actor',p_actor,'reason',p_reason))
 ON CONFLICT(store_id,operation_id,event_type)
 WHERE operation_id IS NOT NULL AND event_type='cancellation_requested'
 DO NOTHING;
 RETURN jsonb_build_object('operationId',p_operation,'subscriptionId',subscription.id,
  'state','requested','requiresProviderConfirmation',true);
END $$;
REVOKE ALL ON FUNCTION public.commercial_request_cancellation(uuid,uuid,uuid,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_request_cancellation(uuid,uuid,uuid,text)
 TO service_role;
-- Control may inspect another store, but only after verified admin identity.
CREATE FUNCTION public.commercial_control_store_snapshot(
 p_actor uuid,p_store uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT commercial_private.control_verified(p_actor)
 THEN RAISE EXCEPTION 'COMMERCIAL_CONTROL_DENIED' USING errcode='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.stores WHERE id=p_store)
 THEN RAISE EXCEPTION 'COMMERCIAL_STORE_NOT_FOUND';END IF;
 RETURN commercial_private.rights(p_store);
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_store_snapshot(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_control_store_snapshot(uuid,uuid)
 TO service_role;
COMMIT;
