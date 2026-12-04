-- CANDIDATO P0 fase 2, NÃO aplicar no banco oficial antes de MFA/recuperação aprovados.
-- Exigir AAL2 e TOTP individual verificado, vínculo de sessão e data de expiração.
-- JWT deve ter sido verificado por Auth/PostgREST; claims não são fonte confiável fora desse boundary.
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.has_platform_admin_membership()
 AND (SELECT auth.jwt()->>'aal')='aal2'
 AND CASE WHEN (SELECT auth.jwt()->>'exp') ~ '^[0-9]{1,12}$'
          THEN (SELECT (auth.jwt()->>'exp')::bigint)>extract(epoch from statement_timestamp())
          ELSE false END
 AND EXISTS (
   SELECT 1 FROM auth.sessions s JOIN auth.mfa_factors f ON f.id=s.factor_id AND f.user_id=s.user_id
   JOIN auth.users u ON u.id=s.user_id
   WHERE s.id::text=(SELECT auth.jwt()->>'session_id') AND s.user_id=(SELECT auth.uid())
     AND u.deleted_at IS NULL AND NOT coalesce(u.is_anonymous,false)
     AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=statement_timestamp())
     AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>statement_timestamp())
     AND f.factor_type::text='totp' AND f.status::text='verified'
 )
$$;
-- Deliberately no change to grants or existing code_config. Code route can be removed only after activation approval.
