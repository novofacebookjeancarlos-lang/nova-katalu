-- Finalize the store's chosen identity without replacing its UUID or commercial contract.
CREATE OR REPLACE FUNCTION public.commercial_set_store_identity(p_actor uuid,p_name text,p_slug text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE shop uuid; current_slug text; current_name text;
BEGIN
 IF p_actor IS NULL OR p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 100
 OR p_slug IS NULL OR p_slug !~ '^[a-z0-9]([a-z0-9-]{1,30}[a-z0-9])$'
 OR p_slug ~ '^loja-[0-9a-f]{18}$'
 OR p_slug = ANY(ARRAY['www','app','admin','api','painel','auth','static','cdn','img','control','demo','assets','mail','email','checkout','support','login','dashboard','suporte','register','cadastro','onboarding','plans','plano','planos','pagamento','pagamentos','webhook','webhooks','katalu','root','help','sobre','contato','public','status','catalogo','formulario','pagina-loja','send','rsend','demo-moda','demo-classico','demo-suplementos','demo-tenis','demo-beleza','demo-geral'])
 THEN RAISE EXCEPTION 'COMMERCIAL_IDENTITY_INVALID' USING errcode='22023'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text,92061205));
 SELECT id,slug,draft->>'name' INTO shop,current_slug,current_name FROM public.stores WHERE owner_id=p_actor ORDER BY id LIMIT 1 FOR UPDATE;
 IF shop IS NOT NULL THEN
  IF NOT commercial_private.owner_verified(shop,p_actor) THEN RAISE EXCEPTION 'COMMERCIAL_IDENTITY_REQUIRED' USING errcode='42501'; END IF;
  IF current_slug <> 'loja-'||left(replace(p_actor::text,'-',''),18) THEN
   IF current_slug=p_slug AND current_name=btrim(p_name) THEN RETURN jsonb_build_object('storeId',shop,'slug',current_slug); END IF;
   RAISE EXCEPTION 'COMMERCIAL_IDENTITY_ALREADY_SET' USING errcode='22023';
  END IF;
 ELSE
  shop:=public.commercial_ensure_minimal_store(p_actor,p_slug);
 END IF;
 UPDATE public.stores SET slug=p_slug,draft=jsonb_set(coalesce(draft,'{}'::jsonb),'{name}',to_jsonb(btrim(p_name)),true),draft_revision=draft_revision+1
 WHERE id=shop AND owner_id=p_actor;
 RETURN jsonb_build_object('storeId',shop,'slug',p_slug);
END $fn$;
REVOKE ALL ON FUNCTION public.commercial_set_store_identity(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_set_store_identity(uuid,text,text) TO service_role;
