-- CANDIDATE ONLY. No hosted migration or activation authorized.
-- One live-session predicate, shared by authenticated RPCs and service-role adapters.
CREATE FUNCTION control_private.verified_admin_session(p_actor uuid,p_session uuid,p_exp bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_actor IS NOT NULL AND p_session IS NOT NULL AND p_exp IS NOT NULL AND p_exp>extract(epoch from statement_timestamp())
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
 SELECT coalesce(public.has_platform_admin_membership(),false)
 AND coalesce((SELECT auth.jwt()->>'aal')='aal2',false)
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

-- Initial setup is serialized with role changes, and cannot be used for recovery
-- after an administrator exists. The server independently verifies configured email.
CREATE FUNCTION public.control_bootstrap_verified(actor uuid,session_id uuid,token_exp bigint,configured_email text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF token_exp IS NULL OR token_exp<=extract(epoch FROM statement_timestamp()) OR configured_email IS NULL OR NOT EXISTS (
  SELECT 1 FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id
  WHERE u.id=actor AND s.id=session_id AND lower(trim(u.email))=configured_email
    AND u.deleted_at IS NULL AND NOT coalesce(u.is_anonymous,false) AND u.email_confirmed_at IS NOT NULL
    AND (u.banned_until IS NULL OR u.banned_until<=statement_timestamp())
    AND (s.not_after IS NULL OR s.not_after>statement_timestamp())
    AND NOT EXISTS (SELECT 1 FROM control_private.account_blocks b WHERE b.user_id=u.id)
    AND NOT EXISTS (SELECT 1 FROM control_private.revoked_account_sessions v WHERE v.session_id=s.id)
    AND NOT EXISTS (SELECT 1 FROM public.stores t WHERE t.owner_id=u.id)
    AND NOT EXISTS (SELECT 1 FROM public.store_members m WHERE m.user_id=u.id)
 ) THEN RAISE insufficient_privilege; END IF;
 PERFORM pg_advisory_xact_lock(91260301);
 IF EXISTS(SELECT 1 FROM public.platform_admins) THEN RETURN false; END IF;
 INSERT INTO public.platform_admins(user_id) VALUES(actor);
 INSERT INTO control_private.account_operations(actor_id,target_id,action,reason,outcome)
 VALUES(actor,actor,'grant_admin','Initial verified Control bootstrap','completed');
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.control_bootstrap_verified(uuid,uuid,bigint,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.control_bootstrap_verified(uuid,uuid,bigint,text) TO service_role;

-- SEG-12: only actual internal operations or the verified server may attest outcomes.
REVOKE ALL ON FUNCTION public.control_account_log(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.control_account_log_verified(actor uuid,session_id uuid,token_exp bigint,target uuid,operation text,reason text,outcome text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF control_private.verified_admin_session(actor,session_id,token_exp) IS NOT TRUE
 OR operation IS NULL OR operation NOT IN ('invite','edit_name','edit_email','reset_password','suspend','reactivate','revoke_sessions','delete','reconcile_payment','edit_store')
 OR outcome IS NULL OR outcome NOT IN ('requested','completed','failed')
 OR coalesce(length(trim(reason)),0) NOT BETWEEN 5 AND 300
 OR (target IS NULL AND (operation<>'invite' OR outcome='completed'))
 THEN RAISE insufficient_privilege; END IF;
 INSERT INTO control_private.account_operations(actor_id,target_id,action,reason,outcome)
 VALUES(actor,target,operation,trim(reason),outcome);
END $$;
REVOKE ALL ON FUNCTION public.control_account_log_verified(uuid,uuid,bigint,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.control_account_log_verified(uuid,uuid,bigint,uuid,text,text,text) TO service_role;
