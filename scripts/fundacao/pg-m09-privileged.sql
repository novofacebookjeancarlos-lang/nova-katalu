-- Targeted effective ACL checks for the reviewed Eva security boundaries.
DO $$
DECLARE signature text; role_name text;
BEGIN
 FOR signature IN SELECT unnest(ARRAY[
 'public.reserve_media_upload(uuid,integer)',
 'public.control_change_admin_verified(uuid,uuid,bigint,uuid,boolean,text)',
 'public.control_refund_reserve_verified(uuid,uuid,bigint,text,uuid,integer,text)',
 'public.control_refund_update_verified(uuid,uuid,bigint,text,text)',
 'public.control_bootstrap_verified(uuid,uuid,bigint,text)'])
 LOOP
  IF NOT has_function_privilege('service_role',signature,'EXECUTE') THEN RAISE EXCEPTION 'server adapter missing grant: %',signature; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF has_function_privilege(role_name,signature,'EXECUTE') THEN RAISE EXCEPTION 'unexpected grant % to %',signature,role_name; END IF;
  END LOOP;
  IF NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(signature) AND p.prosecdef AND 'search_path=""'=ANY(p.proconfig))
   THEN RAISE EXCEPTION 'privileged boundary missing fixed search_path: %',signature; END IF;
 END LOOP;
 FOR signature IN SELECT unnest(ARRAY[
 'control_private.verified_admin_session(uuid,uuid,bigint)',
 'public.control_change_admin(uuid,uuid,boolean,text)',
 'public.control_refund_reserve(uuid,text,uuid,integer,text)',
 'public.control_refund_update(uuid,text,text)'])
 LOOP
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(role_name,signature,'EXECUTE') THEN RAISE EXCEPTION 'retired/private authority exposed % to %',signature,role_name; END IF;
  END LOOP;
 END LOOP;
END $$;
-- Unpublished and pending fixture must not acquire public access via media fast path.
DO $$ BEGIN
 IF public.shop_available('20000000-0000-4000-8000-000000000001') IS TRUE
 OR public.public_catalog('eva-a') IS NOT NULL THEN RAISE EXCEPTION 'unpublished/denied media fixture publicly visible'; END IF;
END $$;

-- Review exact effective grants of the inspected billing boundaries; no new authority.
DO $$
DECLARE sig text; role_name text; fid regprocedure;
BEGIN
 FOR sig IN SELECT unnest(ARRAY[
 'public.billing_admit_asaas(text,uuid,text,text,text)',
 'public.billing_single_admission_ready()',
 'public.billing_apply_fenced_payment(text,uuid,bigint,uuid,jsonb)',
 'public.billing_quote_target(uuid,uuid,text,uuid,uuid,boolean)'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL OR NOT has_function_privilege('service_role',fid,'EXECUTE')
   OR has_function_privilege('anon',fid,'EXECUTE') OR has_function_privilege('authenticated',fid,'EXECUTE')
   OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=fid AND p.prosecdef AND 'search_path=""'=ANY(p.proconfig))
  THEN RAISE EXCEPTION 'reviewed billing service boundary mismatch: %',sig; END IF;
 END LOOP;
 FOR sig IN SELECT unnest(ARRAY[
 'public.billing_request_replay(bigint,uuid,text)',
 'public.billing_queue_health()',
 'public.billing_finance_overview_v3()',
 'public.billing_control_request_observation(text,text)',
 'public.billing_control_refund_applied(text)',
 'public.control_billing_reconciliation(integer,text)'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL OR NOT has_function_privilege('authenticated',fid,'EXECUTE')
   OR has_function_privilege('anon',fid,'EXECUTE')
   OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=fid AND p.prosecdef AND 'search_path=""'=ANY(p.proconfig))
  THEN RAISE EXCEPTION 'reviewed billing Control boundary mismatch: %',sig; END IF;
 END LOOP;
 FOR sig IN SELECT unnest(ARRAY[
 'public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)',
 'public.ai_observe_topup(uuid,text,text,integer,text,text)',
 'public.billing_enqueue_asaas(text,uuid,text,text,text)',
 'billing_private.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)',
 'billing_private.ai_observe_topup(uuid,text,text,integer,text,text)',
 'billing_private.require_replay_admin()'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL THEN RAISE EXCEPTION 'private authority absent: %',sig; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(role_name,fid,'EXECUTE') THEN RAISE EXCEPTION 'private authority exposed: % %',sig,role_name; END IF;
  END LOOP;
 END LOOP;
END $$;

-- Exact ACLs for inspected cancellation and merchant mutation boundaries.
DO $$
DECLARE sig text; fid regprocedure; role_name text;
BEGIN
 FOR sig IN SELECT unnest(ARRAY[
 'public.billing_request_cancellation_v3(uuid,uuid,text,uuid)',
 'public.billing_claim_cancellation_v3(uuid,text,uuid)',
 'public.billing_cancellation_ready_v3(uuid,text,uuid,uuid,jsonb)',
 'public.billing_confirm_cancellation_v3(uuid,text,uuid,uuid,text,boolean)',
 'public.storefront_verify_owner_session(uuid,uuid,uuid)'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL OR NOT has_function_privilege('service_role',fid,'EXECUTE') OR has_function_privilege('anon',fid,'EXECUTE') OR has_function_privilege('authenticated',fid,'EXECUTE') OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=fid AND p.prosecdef AND 'search_path=""'=ANY(p.proconfig)) THEN RAISE EXCEPTION 'service boundary mismatch: %',sig; END IF;
 END LOOP;
 FOR sig IN SELECT unnest(ARRAY['public.save_store_shipping_settings(uuid,text,boolean)','public.save_store_shipping_settings_cas(uuid,text,boolean,text,boolean)','public.save_store_theme_patch(uuid,jsonb,jsonb,integer)','public.publish_store_if_revision(uuid,bigint)'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL OR NOT has_function_privilege('authenticated',fid,'EXECUTE') OR has_function_privilege('anon',fid,'EXECUTE') OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=fid AND p.prosecdef AND 'search_path=""'=ANY(p.proconfig)) THEN RAISE EXCEPTION 'merchant boundary mismatch: %',sig; END IF;
 END LOOP;
 FOR sig IN SELECT unnest(ARRAY['public.request_upgrade_cancellation(uuid,uuid)','public.confirm_upgrade_cancellation(uuid,text)','billing_private.request_upgrade_cancellation(uuid,uuid)','billing_private.confirm_upgrade_cancellation(uuid,text)']) LOOP
  fid:=to_regprocedure(sig); IF fid IS NULL THEN RAISE EXCEPTION 'private cancellation absent: %',sig; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(role_name,fid,'EXECUTE') THEN RAISE EXCEPTION 'private cancellation exposed: % %',sig,role_name; END IF;
  END LOOP;
 END LOOP;
END $$;

-- Individually inspected effective M09 access, stock and MP boundaries.
DO $$
DECLARE sig text; fid regprocedure; role_name text;
BEGIN
 FOR sig IN SELECT unnest(ARRAY[
  'personalized_private.paid_plan_current(uuid)','personalized_private.lifetime_active(uuid)',
  'personalized_private.billing_state(uuid)','personalized_private.panel_entitled(uuid)',
  'personalized_private.current_limits(uuid)','personalized_private.mark_support_lock(uuid)'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=fid AND prosecdef AND 'search_path=""'=ANY(proconfig)) THEN RAISE EXCEPTION 'private privileged contract mismatch: %',sig; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(role_name,fid,'EXECUTE') THEN RAISE EXCEPTION 'private authority exposed: % %',sig,role_name; END IF;
  END LOOP;
 END LOOP;
 FOR sig IN SELECT unnest(ARRAY[
  'public.personalized_trial_access(uuid)','public.store_access_allowed(uuid)',
  'ai_private.merchant_access(uuid,uuid)','public.expire_personalized_plans(integer)',
  'public.record_storefront_payment(uuid,uuid,text,integer,text,text)',
  'public.storefront_mp_enqueue(text,text,text,text)','public.commerce_reserve_product_creation(uuid,uuid,uuid)'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL OR NOT has_function_privilege('service_role',fid,'EXECUTE') OR has_function_privilege('anon',fid,'EXECUTE') OR has_function_privilege('authenticated',fid,'EXECUTE') OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=fid AND prosecdef AND 'search_path=""'=ANY(proconfig)) THEN RAISE EXCEPTION 'service privileged contract mismatch: %',sig; END IF;
 END LOOP;
 FOR sig IN SELECT unnest(ARRAY[
  'public.merchant_paid_access(uuid)','public.merchant_plan_limits(uuid)',
  'public.adjust_catalog_stock(uuid,uuid,integer,text)','public.adjust_catalog_stock_with_operation(uuid,uuid,integer,text,uuid)',
  'public.save_catalog_product(uuid,uuid,uuid,text,text,integer,text[],jsonb)'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL OR NOT has_function_privilege('authenticated',fid,'EXECUTE') OR has_function_privilege('anon',fid,'EXECUTE') OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=fid AND prosecdef AND 'search_path=""'=ANY(proconfig)) THEN RAISE EXCEPTION 'merchant privileged contract mismatch: %',sig; END IF;
 END LOOP;
 FOR sig IN SELECT unnest(ARRAY['public.storefront_mp_account_track()','public.storefront_mp_snapshot_attempt()'])
 LOOP
  fid:=to_regprocedure(sig);
  IF fid IS NULL OR has_function_privilege('anon',fid,'EXECUTE') OR has_function_privilege('authenticated',fid,'EXECUTE') OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=fid AND prosecdef AND prorettype='trigger'::regtype AND 'search_path=""'=ANY(proconfig)) OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgfoid=fid AND NOT tgisinternal AND tgenabled<>'D') THEN RAISE EXCEPTION 'trigger boundary mismatch: %',sig; END IF;
 END LOOP;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF has_table_privilege(role_name,'public.storefront_mp_accounts','INSERT,UPDATE,DELETE') OR has_table_privilege(role_name,'public.storefront_mp_inbox','INSERT,UPDATE,DELETE') OR has_table_privilege(role_name,'public.storefront_payment_attempts','INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'merchant can forge MP evidence: %',role_name; END IF;
 END LOOP;
END $$;

-- Direct outcome fabrication must be impossible for all browser roles.
DO $$ BEGIN
 IF has_function_privilege('anon','public.control_account_log_verified(uuid,uuid,bigint,uuid,text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.control_account_log_verified(uuid,uuid,bigint,uuid,text,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.control_account_log_verified(uuid,uuid,bigint,uuid,text,text,text)','EXECUTE')
 OR has_function_privilege('anon','public.control_account_log(uuid,text,text,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.control_account_log(uuid,text,text,text)','EXECUTE')
 OR has_function_privilege('service_role','public.control_account_log(uuid,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'audit authority exposed or missing'; END IF;
END $$;

DO $$ BEGIN
 IF has_table_privilege('anon','control_private.account_operations','INSERT,UPDATE,DELETE')
 OR has_table_privilege('authenticated','control_private.account_operations','INSERT,UPDATE,DELETE')
 THEN RAISE EXCEPTION 'browser can mutate administrative audit table'; END IF;
END $$;

-- Exercise the actual retired RPCs as service_role (even with no account bound).
BEGIN;
SET LOCAL ROLE service_role;
DO $$
BEGIN
 BEGIN PERFORM public.apply_billing_snapshot('fixture','sub_fixture','pay_fixture',500,current_date,'paid',now()); RAISE EXCEPTION 'retired settlement callable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.ai_observe_topup(gen_random_uuid(),'pay_fixture','cus_fixture',500,'sandbox','RECEIVED'); RAISE EXCEPTION 'retired topup callable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.request_upgrade_cancellation(gen_random_uuid(),gen_random_uuid()); RAISE EXCEPTION 'retired cancellation callable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.confirm_upgrade_cancellation(gen_random_uuid(),'sub_fixture'); RAISE EXCEPTION 'retired cancellation confirmation callable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.billing_enqueue_asaas('sandbox',gen_random_uuid(),'fixture','PAYMENT_RECEIVED','pay_fixture'); RAISE EXCEPTION 'retired admission callable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF NOT public.billing_single_admission_ready() THEN RAISE EXCEPTION 'single admission not ready'; END IF;
END $$;
ROLLBACK;
