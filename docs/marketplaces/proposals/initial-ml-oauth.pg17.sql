-- REVIEW ONLY. Not in supabase/migrations. Do not install before the commercial
-- authority includes an approved Mercado Livre entitlement and isolated PG17 tests.
-- No grants to browser roles, no replacement of existing credentials.
BEGIN;
CREATE FUNCTION public.marketplace_finish_initial_ml_oauth(
 p_shop uuid,p_actor uuid,p_session uuid,p_state text,p_nonce text,p_claimed timestamptz,
 p_account text,p_access text,p_refresh text,p_expires timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a public.commerce_oauth_attempts%ROWTYPE; decision jsonb; inserted uuid;
BEGIN
 IF p_state IS NULL OR p_state !~ '^[0-9a-f]{64}$' OR p_nonce IS NULL OR p_nonce !~ '^[0-9a-f]{64}$'
 OR p_account IS NULL OR p_account !~ '^[1-9][0-9]{0,19}$'
 OR p_access IS NULL OR length(p_access) NOT BETWEEN 40 AND 8192
 OR p_refresh IS NULL OR length(p_refresh) NOT BETWEEN 40 AND 8192
 OR p_expires IS NULL OR p_expires<=clock_timestamp()
 OR p_expires>clock_timestamp()+interval '10 years' THEN RETURN false; END IF;
 PERFORM 1 FROM public.stores WHERE id=p_shop AND owner_id=p_actor AND sales_mode='storefront'
  AND suspended_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF public.storefront_verify_owner_session(p_shop,p_actor,p_session) IS DISTINCT FROM true THEN RETURN false; END IF;
 -- Same rights authority. Today this operation is not allowlisted. Fail closed.
 BEGIN
  decision:=public.commercial_operational_access(p_shop,'integration.mercado_livre');
 EXCEPTION WHEN invalid_parameter_value THEN RETURN false;
 END;
 IF decision->'allowed' IS DISTINCT FROM 'true'::jsonb OR decision->>'storeId' IS DISTINCT FROM p_shop::text
 OR decision->>'operation' IS DISTINCT FROM 'integration.mercado_livre' THEN RETURN false; END IF;
 SELECT * INTO a FROM public.commerce_oauth_attempts WHERE state_hash=p_state AND store_id=p_shop
  AND provider='mercado_livre' AND nonce_hash=p_nonce AND claimed_at=p_claimed
  AND expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.commerce_connections(store_id,provider,environment,provider_user_id,encrypted_access,encrypted_refresh,expires_at)
 VALUES(p_shop,'mercado_livre','sandbox',p_account,p_access,p_refresh,p_expires)
 ON CONFLICT DO NOTHING RETURNING store_id INTO inserted;
 IF inserted IS NULL THEN RETURN false; END IF;
 DELETE FROM public.commerce_oauth_attempts WHERE state_hash=p_state;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.marketplace_finish_initial_ml_oauth(uuid,uuid,uuid,text,text,timestamptz,text,text,text,timestamptz)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.marketplace_finish_initial_ml_oauth(uuid,uuid,uuid,text,text,timestamptz,text,text,text,timestamptz) TO service_role;
COMMIT;
