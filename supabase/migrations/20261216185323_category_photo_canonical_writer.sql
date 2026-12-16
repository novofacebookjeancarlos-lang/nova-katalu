BEGIN;
CREATE OR REPLACE FUNCTION public.commercial_category_mutation_with_photo(
 shop uuid, mutation text, category_id uuid, category_name text, category_photo text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE selected_id uuid; resolved_name text;
BEGIN
 IF shop IS NULL OR auth.uid() IS NULL
    OR NOT commercial_private.owner_verified(shop,auth.uid())
    OR mutation IS NULL OR mutation NOT IN ('new','edit')
 THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_SCOPE_DENIED' USING errcode='42501'; END IF;
 IF category_photo IS NOT NULL AND (
   length(category_photo)>2048 OR category_photo !~ (
    '^https://(app[.]kataluu[.]com[.]br|kataluu[.]com[.]br|nova-katalu[.]novofacebookjeancarlos[.]workers[.]dev)/api/media[?]key=vitrina-media(%2[Ff]|/)' ||
    shop::text || '(%2[Ff]|/)product(%2[Ff]|/)[0-9a-fA-F-]{36}[.](jpg|png|webp|avif)$'
   )
 ) THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_PHOTO_INVALID' USING errcode='22023'; END IF;
 resolved_name := category_name;
 IF mutation='edit' AND category_name IS NULL THEN
   PERFORM personalized_private.lock_shop(shop);
   PERFORM 1 FROM public.stores WHERE id=shop FOR UPDATE;
   SELECT c.name INTO resolved_name FROM public.categories c WHERE c.id=category_id AND c.store_id=shop;
 END IF;
 selected_id := public.commercial_category_mutation(shop,mutation,category_id,resolved_name);
 UPDATE public.categories c SET photo=category_photo WHERE c.id=selected_id AND c.store_id=shop;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMMERCIAL_CATEGORY_NOT_FOUND' USING errcode='42501'; END IF;
 RETURN selected_id;
END $fn$;
REVOKE ALL ON FUNCTION public.commercial_category_mutation_with_photo(uuid,text,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.commercial_category_mutation_with_photo(uuid,text,uuid,text,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
