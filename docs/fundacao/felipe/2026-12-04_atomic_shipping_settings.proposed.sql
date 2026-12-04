-- PROPOSTA NÃO APLICADA: depende de revisão do coordenador.
-- Salvar somente settings do frete no JSONB de rascunho, sem sobrescrever
-- outras configurações editadas em paralelo e sem publicar automaticamente.
-- Migrar MerchantShipping.saveSettings para esta RPC SOMENTE após aprovação,
-- com testes de RLS, concorrência e confirmação posterior de publicação.
-- Draft revisions are only for cross-tab conflict detection; never duplicate a theme store.
ALTER TABLE public.stores ADD COLUMN draft_revision bigint NOT NULL DEFAULT 0
  CHECK(draft_revision>=0);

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
   draft_revision=st.draft_revision+1,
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

-- Optimistic CAS for shipping settings across merchant tabs; the pre-existing
-- 3-argument function remains temporarily for compatibility with old clients.
CREATE OR REPLACE FUNCTION public.save_store_shipping_settings_cas(
 shop uuid,origin_postal_code text,allow_pickup boolean,
 p_expected_origin text,p_expected_pickup boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE st public.stores%rowtype;current_origin text;current_pickup boolean;
BEGIN
 -- Fail before row lock for cross-tenant callers. The inner operational RPC
 -- additionally verifies the live session and account-block state.
 IF NOT public.owns_store(shop) OR NOT public.control_account_allowed()
 THEN RAISE EXCEPTION 'Loja indisponível'; END IF;
 SELECT * INTO st FROM public.stores WHERE id=shop FOR UPDATE;
 IF NOT FOUND OR st.suspended_at IS NOT NULL THEN
   RAISE EXCEPTION 'Loja indisponível'; END IF;
 current_origin:=coalesce(st.draft->'settings'->>'originPostalCode','');
 current_pickup:=coalesce((st.draft->'settings'->>'allowPickup')::boolean,false);
 IF current_origin IS DISTINCT FROM coalesce(p_expected_origin,'') OR
   current_pickup IS DISTINCT FROM coalesce(p_expected_pickup,false) THEN
   RAISE EXCEPTION 'STORE_CONCURRENT_EDIT'; END IF;
 RETURN public.save_store_shipping_settings(shop,origin_postal_code,allow_pickup);
END $function$;
REVOKE ALL ON FUNCTION public.save_store_shipping_settings_cas(uuid,text,boolean,text,boolean)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_store_shipping_settings_cas(uuid,text,boolean,text,boolean)
 TO authenticated;

-- Merchant theme keys use compare-and-swap against the last actually saved
-- values. Unrelated shipping updates are merged, not overwritten by stale editors.
CREATE OR REPLACE FUNCTION public.save_store_theme_patch(
 p_store uuid,p_expected jsonb,p_patch jsonb,p_onboarding integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE st public.stores%rowtype; current_draft jsonb;
 k text; v jsonb; setting_key text; setting_value jsonb;
 actor uuid; sid uuid;
BEGIN
 actor:=(SELECT auth.uid());
 IF actor IS NULL OR NOT public.control_account_allowed()
   OR coalesce((SELECT auth.jwt())->>'session_id','') !~
       '^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
 THEN RAISE EXCEPTION 'STORE_SESSION_INVALID'; END IF;
 sid:=((SELECT auth.jwt())->>'session_id')::uuid;
 IF NOT EXISTS(SELECT 1 FROM auth.sessions se JOIN auth.users u ON u.id=se.user_id
   WHERE se.id=sid AND se.user_id=actor AND u.deleted_at IS NULL
     AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
     AND coalesce(u.is_anonymous,false)=false)
 THEN RAISE EXCEPTION 'STORE_SESSION_INVALID'; END IF;
 SELECT * INTO st FROM public.stores WHERE id=p_store FOR UPDATE;
 IF NOT FOUND OR st.owner_id IS DISTINCT FROM actor OR st.suspended_at IS NOT NULL
 THEN RAISE EXCEPTION 'STORE_OWNER_DENIED'; END IF;
 IF jsonb_typeof(p_expected)<>'object' OR jsonb_typeof(p_patch)<>'object'
    OR p_onboarding NOT BETWEEN 1 AND 7 OR (SELECT count(*) FROM jsonb_each(p_patch))>80
 THEN RAISE EXCEPTION 'STORE_PATCH_INVALID'; END IF;
 current_draft:=coalesce(st.draft,'{}'::jsonb);
 FOR k,v IN SELECT key,value FROM jsonb_each(p_patch) LOOP
   IF k='settings' THEN
     IF jsonb_typeof(v)<>'object' THEN RAISE EXCEPTION 'STORE_PATCH_INVALID'; END IF;
     IF jsonb_typeof(current_draft->'settings') IS DISTINCT FROM 'object' THEN
       current_draft:=jsonb_set(current_draft,'{settings}','{}'::jsonb,true);
     END IF;
     FOR setting_key,setting_value IN SELECT key,value FROM jsonb_each(v) LOOP
       IF setting_key IN ('originPostalCode','allowPickup') THEN
         RAISE EXCEPTION 'STORE_SETTINGS_USE_SHIPPING_RPC';
       END IF;
       IF current_draft->'settings'->setting_key IS DISTINCT FROM
          p_expected->'settings'->setting_key THEN
         RAISE EXCEPTION 'STORE_CONCURRENT_EDIT';
       END IF;
       current_draft:=jsonb_set(current_draft,ARRAY['settings',setting_key],setting_value,true);
     END LOOP;
   ELSE
     IF k IN ('originPostalCode','allowPickup') OR
       current_draft->k IS DISTINCT FROM p_expected->k THEN
       RAISE EXCEPTION 'STORE_CONCURRENT_EDIT';
     END IF;
     current_draft:=jsonb_set(current_draft,ARRAY[k],v,true);
   END IF;
 END LOOP;
 UPDATE public.stores SET draft=current_draft,draft_revision=draft_revision+1,
   onboarding_step=p_onboarding
 WHERE id=p_store;
 RETURN jsonb_build_object('draft',current_draft,'revision',st.draft_revision+1);
END $function$;
REVOKE ALL ON FUNCTION public.save_store_theme_patch(uuid,jsonb,jsonb,integer)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_store_theme_patch(uuid,jsonb,jsonb,integer)
 TO authenticated;

-- Publishing checks the revision saved in THIS editor; unrelated cross-tab
-- changes made after saving must not be published unexpectedly.
CREATE OR REPLACE FUNCTION public.publish_store_if_revision(
 p_store uuid,p_expected_revision bigint
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE st public.stores%rowtype;actor uuid;sid uuid;
BEGIN
 actor:=(SELECT auth.uid());
 IF actor IS NULL OR NOT public.control_account_allowed() OR
   coalesce((SELECT auth.jwt())->>'session_id','') !~
   '^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
 THEN RAISE EXCEPTION 'STORE_SESSION_INVALID'; END IF;
 sid:=((SELECT auth.jwt())->>'session_id')::uuid;
 IF NOT EXISTS(SELECT 1 FROM auth.sessions se JOIN auth.users u ON u.id=se.user_id
   WHERE se.id=sid AND se.user_id=actor AND u.deleted_at IS NULL
     AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp()))
 THEN RAISE EXCEPTION 'STORE_SESSION_INVALID'; END IF;
 SELECT * INTO st FROM public.stores WHERE id=p_store FOR UPDATE;
 IF NOT FOUND OR st.owner_id IS DISTINCT FROM actor OR st.suspended_at IS NOT NULL
   THEN RAISE EXCEPTION 'STORE_OWNER_DENIED'; END IF;
 IF p_expected_revision IS DISTINCT FROM st.draft_revision
   THEN RAISE EXCEPTION 'STORE_CONCURRENT_EDIT'; END IF;
 PERFORM public.publish_store(p_store);
 RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.publish_store_if_revision(uuid,bigint)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.publish_store_if_revision(uuid,bigint)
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
