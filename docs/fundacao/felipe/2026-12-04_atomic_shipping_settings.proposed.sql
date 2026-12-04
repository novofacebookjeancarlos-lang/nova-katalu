-- PROPOSTA NÃO APLICADA: depende de revisão do coordenador.
-- Salvar somente settings do frete no JSONB de rascunho, sem sobrescrever
-- outras configurações editadas em paralelo e sem publicar automaticamente.
-- Migrar MerchantShipping.saveSettings para esta RPC SOMENTE após aprovação,
-- com testes de RLS, concorrência e confirmação posterior de publicação.
CREATE OR REPLACE FUNCTION public.save_store_shipping_settings(
 shop uuid, origin_postal_code text, allow_pickup boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE target public.stores%rowtype; new_settings jsonb; is_active boolean;
 sid uuid; actor uuid;
BEGIN
 actor:=(SELECT auth.uid());
 IF actor IS NULL OR NOT public.control_account_allowed() THEN
   RAISE EXCEPTION 'Conta sem permissão';
 END IF;
 -- Supabase JWT revocation control: a valid signature is insufficient after logout.
 IF coalesce((SELECT auth.jwt())->>'session_id','') !~
    '^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
 THEN RAISE EXCEPTION 'Sessão inválida'; END IF;
 sid:=((SELECT auth.jwt())->>'session_id')::uuid;
 IF NOT EXISTS(SELECT 1 FROM auth.sessions se JOIN auth.users u ON u.id=se.user_id
    WHERE se.id=sid AND se.user_id=actor AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
      AND coalesce(u.is_anonymous,false)=false) THEN
   RAISE EXCEPTION 'Sessão encerrada ou conta suspensa';
 END IF;
 SELECT * INTO target FROM public.stores WHERE id=shop FOR UPDATE;
 IF NOT FOUND OR target.owner_id IS DISTINCT FROM actor OR target.suspended_at IS NOT NULL
   OR target.sales_mode<>'storefront' THEN
   RAISE EXCEPTION 'Loja indisponível';
 END IF;
 IF allow_pickup IS NULL OR origin_postal_code IS NULL OR
    (origin_postal_code<>'' AND origin_postal_code !~ '^[0-9]{8}$') OR
    (origin_postal_code='' AND allow_pickup=false) THEN
   RAISE EXCEPTION 'Origem ou retirada inválida';
 END IF;
 new_settings:=jsonb_build_object('originPostalCode',origin_postal_code,
                                  'allowPickup',allow_pickup);
 is_active:=target.published IS NOT NULL AND target.onboarding_step>=7;
 -- Operational fields become effective immediately (when already published),
 -- but NEVER publish a pending theme, banner, catalogue, price or legal page.
 UPDATE public.stores st SET
   draft=jsonb_set(coalesce(st.draft,'{}'::jsonb),'{settings}',
     (CASE WHEN jsonb_typeof(st.draft->'settings')='object'
        THEN st.draft->'settings' ELSE '{}'::jsonb END)||new_settings,true),
   published=CASE WHEN is_active THEN
     jsonb_set(st.published,'{settings}',
       (CASE WHEN jsonb_typeof(st.published->'settings')='object'
         THEN st.published->'settings' ELSE '{}'::jsonb END)||new_settings,true)
     ELSE st.published END
 WHERE st.id=shop AND st.owner_id=actor AND st.suspended_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Loja indisponível'; END IF;
 RETURN new_settings||jsonb_build_object('active',is_active);
END $function$;
REVOKE ALL ON FUNCTION public.save_store_shipping_settings(uuid,text,boolean)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_store_shipping_settings(uuid,text,boolean)
 TO authenticated;

-- Service-role-only helper for the authenticated merchant readiness endpoint.
-- A JWT can remain cryptographically valid after its session is revoked.
CREATE OR REPLACE FUNCTION public.storefront_verify_owner_session(
 p_store uuid,p_user uuid,p_session uuid
) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT p_store IS NOT NULL AND p_user IS NOT NULL AND p_session IS NOT NULL
  AND EXISTS(SELECT 1 FROM public.stores st
     JOIN auth.users u ON u.id=st.owner_id
     JOIN auth.sessions se ON se.user_id=u.id AND se.id=p_session
     WHERE st.id=p_store AND st.owner_id=p_user
       AND st.suspended_at IS NULL
       AND u.deleted_at IS NULL
       AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
       AND coalesce(u.is_anonymous,false)=false)
  AND NOT EXISTS(SELECT 1 FROM control_private.account_blocks ab
     WHERE ab.user_id=p_user)
$$;
REVOKE ALL ON FUNCTION public.storefront_verify_owner_session(uuid,uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_verify_owner_session(uuid,uuid,uuid)
 TO service_role;

-- Homologação em DB isolado:
-- 1. Usuário da loja A não altera settings de B.
-- 2. Duas alterações paralelas (ex.: nome da loja e CEP) preservam ambas.
-- 3. Update de settings não altera published nem efetua cobrança.
-- 4. Payload com CEP incorreto falha sem modificar draft.
-- 5. Depois de publish_store autorizado, published.settings reflete o draft.
-- 6. Não habilitar client-side chamada direta antes da aprovação do coordenador.
