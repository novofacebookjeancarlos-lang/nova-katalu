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
 'public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)',
 'public.ai_observe_topup(uuid,text,text,integer,text,text)',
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
 'public.request_upgrade_cancellation(uuid,uuid)',
 'public.confirm_upgrade_cancellation(uuid,text)',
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
 FOR sig IN SELECT unnest(ARRAY['billing_private.request_upgrade_cancellation(uuid,uuid)','billing_private.confirm_upgrade_cancellation(uuid,text)']) LOOP
  fid:=to_regprocedure(sig); IF fid IS NULL THEN RAISE EXCEPTION 'private cancellation absent: %',sig; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(role_name,fid,'EXECUTE') THEN RAISE EXCEPTION 'private cancellation exposed: % %',sig,role_name; END IF;
  END LOOP;
 END LOOP;
END $$;
