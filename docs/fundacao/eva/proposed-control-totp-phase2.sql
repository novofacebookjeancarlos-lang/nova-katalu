-- CANDIDATE ONLY. No hosted migration or activation authorized.
-- One live-session predicate, shared by authenticated RPCs and service-role adapters.
CREATE FUNCTION control_private.verified_admin_session(p_actor uuid,p_session uuid,p_exp bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_actor IS NOT NULL AND p_session IS NOT NULL AND p_exp>extract(epoch from statement_timestamp())
 AND EXISTS (
   SELECT 1 FROM auth.sessions s JOIN auth.mfa_factors f ON f.id=s.factor_id AND f.user_id=s.user_id
   JOIN auth.users u ON u.id=s.user_id JOIN public.platform_admins a ON a.user_id=u.id
   WHERE s.id=p_session AND s.user_id=p_actor
     AND u.deleted_at IS NULL AND NOT coalesce(u.is_anonymous,false)
     AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=statement_timestamp())
     AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>statement_timestamp())
     AND f.factor_type::text='totp' AND f.status::text='verified'
     AND NOT EXISTS (SELECT 1 FROM control_private.account_blocks b WHERE b.user_id=u.id)
     AND NOT EXISTS (SELECT 1 FROM control_private.revoked_account_sessions v WHERE v.session_id=s.id)
 )
$$;
REVOKE ALL ON FUNCTION control_private.verified_admin_session(uuid,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.has_platform_admin_membership()
 AND (SELECT auth.jwt()->>'aal')='aal2'
 AND CASE WHEN (SELECT auth.jwt()->>'exp') ~ '^[0-9]{1,12}$'
       AND (SELECT auth.jwt()->>'session_id') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 THEN control_private.verified_admin_session(auth.uid(),(auth.jwt()->>'session_id')::uuid,(auth.jwt()->>'exp')::bigint)
 ELSE false END
$$;
CREATE FUNCTION public.control_verified_admin_session()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT public.is_platform_admin() $$;
REVOKE ALL ON FUNCTION public.control_verified_admin_session() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.control_verified_admin_session() TO authenticated;
-- Server-only wrappers verify actor/session inside the same SQL transaction as the write.
-- Original service-role signatures stay present for compatibility, but cannot be invoked directly.
CREATE FUNCTION public.control_change_admin_verified(actor uuid,session_id uuid,token_exp bigint,target uuid,grant_access boolean,reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(actor,session_id,token_exp) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 PERFORM public.control_change_admin(actor,target,grant_access,reason);
END $$;
CREATE FUNCTION public.control_refund_reserve_verified(actor uuid,session_id uuid,token_exp bigint,payment text,shop uuid,amount int,reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(actor,session_id,token_exp) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 RETURN public.control_refund_reserve(actor,payment,shop,amount,reason);
END $$;
CREATE FUNCTION public.control_refund_update_verified(actor uuid,session_id uuid,token_exp bigint,payment text,new_state text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(actor,session_id,token_exp) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 PERFORM public.control_refund_update(actor,payment,new_state);
END $$;
REVOKE ALL ON FUNCTION public.control_change_admin(uuid,uuid,boolean,text),public.control_refund_reserve(uuid,text,uuid,int,text),public.control_refund_update(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.control_change_admin_verified(uuid,uuid,bigint,uuid,boolean,text),public.control_refund_reserve_verified(uuid,uuid,bigint,text,uuid,int,text),public.control_refund_update_verified(uuid,uuid,bigint,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.control_change_admin_verified(uuid,uuid,bigint,uuid,boolean,text),public.control_refund_reserve_verified(uuid,uuid,bigint,text,uuid,int,text),public.control_refund_update_verified(uuid,uuid,bigint,text,text) TO service_role;
-- A shared code is never sufficient after phase 2. Keep old RPC signature for clients, deny all.
CREATE OR REPLACE FUNCTION public.unlock_control_code(p_code text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT false $$;
REVOKE ALL ON FUNCTION public.unlock_control_code(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.unlock_control_code(text) TO authenticated;
