-- PROPOSTA — NEVER apply to hosted database before approval. Test only in disposable PG.
-- Phase 1: both administrative authorization branches must have a live, owned Auth session.
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT public.has_platform_admin_membership()
 AND EXISTS (SELECT 1 FROM auth.sessions s
             WHERE s.id::text=(SELECT auth.jwt()->>'session_id') AND s.user_id=(SELECT auth.uid()))
 AND (
   coalesce((SELECT auth.jwt()->>'aal')='aal2',false)
   OR EXISTS(SELECT 1 FROM control_private.code_sessions c JOIN auth.sessions s ON s.id=c.session_id
             WHERE c.session_id::text=(SELECT auth.jwt()->>'session_id')
               AND s.user_id=(SELECT auth.uid()) AND c.expires_at>statement_timestamp())
 )
$$;
-- Existing grants remain unchanged; do not grant to anonymous.
-- Phase 1: prevent direct Storage API access by blocked/suspended/revoked account.
CREATE OR REPLACE FUNCTION public.owns_media_path(object_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT public.control_account_allowed() AND EXISTS(
   SELECT 1 FROM public.stores s WHERE s.owner_id=(SELECT auth.uid())
     AND s.id::text=split_part(object_name,'/',1) AND split_part(object_name,'/',2) IN ('logo','product')
 )
$$;
-- Phase 2 (not applied here): require AAL2 for high-risk operations, remove the shared code
-- only after unique admin enrollment, backup admin and recovery procedure are validated.
