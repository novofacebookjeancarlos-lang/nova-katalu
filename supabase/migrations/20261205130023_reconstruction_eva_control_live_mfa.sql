-- Recheck live MFA within the same transaction as the canonical Control operation.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION public.commercial_control_catalog_verified(actor uuid,p_session uuid,p_exp bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(actor,p_session,p_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 RETURN public.commercial_control_catalog(actor);
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_catalog(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commercial_control_catalog_verified(uuid,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_control_catalog_verified(uuid,uuid,bigint) TO service_role;
CREATE FUNCTION public.commercial_control_define_offer_verified(p_actor uuid,p_code text,p_name text,p_kind text,p_mode text,p_products integer,p_photos integer,p_service text,p_dependencies text[],p_max_quantity integer,p_private_store uuid,p_status text,p_session uuid,p_exp bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(p_actor,p_session,p_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 RETURN public.commercial_control_define_offer(p_actor,p_code,p_name,p_kind,p_mode,p_products,p_photos,p_service,p_dependencies,p_max_quantity,p_private_store,p_status);
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_define_offer(uuid,text,text,text,text,integer,integer,text,text[],integer,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commercial_control_define_offer_verified(uuid,text,text,text,text,integer,integer,text,text[],integer,uuid,text,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_control_define_offer_verified(uuid,text,text,text,text,integer,integer,text,text[],integer,uuid,text,uuid,bigint) TO service_role;
CREATE FUNCTION public.commercial_control_publish_price_verified(p_actor uuid,p_code text,p_version text,p_monthly_cents integer,p_enable_sales boolean,p_enable_feature boolean,p_session uuid,p_exp bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(p_actor,p_session,p_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 RETURN public.commercial_control_publish_price(p_actor,p_code,p_version,p_monthly_cents,p_enable_sales,p_enable_feature);
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_publish_price(uuid,text,text,integer,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commercial_control_publish_price_verified(uuid,text,text,integer,boolean,boolean,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_control_publish_price_verified(uuid,text,text,integer,boolean,boolean,uuid,bigint) TO service_role;
CREATE FUNCTION public.commercial_control_availability_verified(p_actor uuid,p_code text,p_sales boolean,p_feature boolean,p_session uuid,p_exp bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(p_actor,p_session,p_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 RETURN public.commercial_control_availability(p_actor,p_code,p_sales,p_feature);
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_availability(uuid,text,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commercial_control_availability_verified(uuid,text,boolean,boolean,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_control_availability_verified(uuid,text,boolean,boolean,uuid,bigint) TO service_role;
CREATE FUNCTION public.commercial_control_grant_verified(p_actor uuid,p_store uuid,p_quote uuid,p_kind text,p_starts_on date,p_ends_exclusive date,p_reason text,p_session uuid,p_exp bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(p_actor,p_session,p_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 RETURN public.commercial_control_grant(p_actor,p_store,p_quote,p_kind,p_starts_on,p_ends_exclusive,p_reason);
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_grant(uuid,uuid,uuid,text,date,date,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commercial_control_grant_verified(uuid,uuid,uuid,text,date,date,text,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_control_grant_verified(uuid,uuid,uuid,text,date,date,text,uuid,bigint) TO service_role;
CREATE FUNCTION public.commercial_control_revoke_grant_verified(p_actor uuid,p_store uuid,p_grant uuid,p_reason text,p_session uuid,p_exp bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(p_actor,p_session,p_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 RETURN public.commercial_control_revoke_grant(p_actor,p_store,p_grant,p_reason);
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_revoke_grant(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commercial_control_revoke_grant_verified(uuid,uuid,uuid,text,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_control_revoke_grant_verified(uuid,uuid,uuid,text,uuid,bigint) TO service_role;
CREATE FUNCTION public.commercial_control_store_snapshot_verified(p_actor uuid,p_store uuid,p_session uuid,p_exp bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(p_actor,p_session,p_exp) IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
 RETURN public.commercial_control_store_snapshot(p_actor,p_store);
END $$;
REVOKE ALL ON FUNCTION public.commercial_control_store_snapshot(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.commercial_control_store_snapshot_verified(uuid,uuid,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_control_store_snapshot_verified(uuid,uuid,uuid,bigint) TO service_role;
COMMIT;
