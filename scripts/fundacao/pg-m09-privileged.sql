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
