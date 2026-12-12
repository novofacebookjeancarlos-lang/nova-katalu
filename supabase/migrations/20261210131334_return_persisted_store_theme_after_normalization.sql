-- Preserve ownership, live session, and field-level compare-and-set; return the post-trigger row.
CREATE OR REPLACE FUNCTION public.save_store_theme_patch(p_store uuid, p_expected jsonb, p_patch jsonb, p_onboarding integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 WHERE id=p_store
 RETURNING draft,draft_revision INTO st.draft,st.draft_revision;
 -- The normalization trigger can change the input. Return the actual persisted snapshot.
 RETURN jsonb_build_object('draft',st.draft,'revision',st.draft_revision);
END $function$;
