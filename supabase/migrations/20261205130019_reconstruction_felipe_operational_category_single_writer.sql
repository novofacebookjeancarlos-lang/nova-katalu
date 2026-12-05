-- FELIPE + ADÃO + EVA: review-only category admission (PG17 disposable).
-- No subscription metadata, no independent pricing or category cap.
-- Owners may always delete existing records to reduce consumed resources.
-- Category writes are serialized on the SAME tenant row as product imports.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION public.commercial_category_mutation(
 shop uuid,mutation text,category_id uuid,category_name text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE selected_id uuid; allowed jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT commercial_private.owner_verified(shop,auth.uid())
  OR mutation NOT IN ('new','edit','delete')
 THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_SCOPE_DENIED' USING errcode='42501';END IF;
 IF mutation<>'delete' AND
   (category_name IS NULL OR length(trim(category_name)) NOT BETWEEN 1 AND 100)
 THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_INPUT_INVALID' USING errcode='22023';END IF;
 IF mutation='new' AND category_id IS NOT NULL
  OR mutation<>'new' AND category_id IS NULL
 THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_INPUT_INVALID' USING errcode='22023';END IF;
 PERFORM personalized_private.lock_shop(shop);
 PERFORM 1 FROM public.stores WHERE id=shop FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_STORE_MISSING' USING errcode='42501';END IF;
 IF mutation<>'delete' THEN
   allowed:=public.commercial_operational_access(shop,'catalog.category.write');
   IF (allowed->>'allowed')::boolean IS DISTINCT FROM true
   THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_RIGHT_DENIED' USING errcode='42501';END IF;
 END IF;
 IF mutation='new' THEN
  INSERT INTO public.categories(store_id,name)
  VALUES(shop,trim(category_name)) RETURNING id INTO selected_id;
 ELSIF mutation='edit' THEN
  UPDATE public.categories SET name=trim(category_name)
   WHERE id=category_id AND store_id=shop RETURNING id INTO selected_id;
 ELSE
  DELETE FROM public.categories WHERE id=category_id AND store_id=shop
   RETURNING id INTO selected_id;
 END IF;
 IF selected_id IS NULL THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_NOT_FOUND' USING errcode='42501';END IF;
 RETURN selected_id;
END $fn$;
REVOKE ALL ON FUNCTION public.commercial_category_mutation(uuid,text,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_category_mutation(uuid,text,uuid,text)
 TO authenticated;

-- Remove direct API mutations; import (SECURITY DEFINER) and canonical AI
-- writer retain owner-scoped database rights. Categories are not an extra
-- billable resource and no separate usage counter is introduced.
REVOKE INSERT,UPDATE,DELETE ON public.categories FROM PUBLIC,anon,authenticated;
COMMIT;
