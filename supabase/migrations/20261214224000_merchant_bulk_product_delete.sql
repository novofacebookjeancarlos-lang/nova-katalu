-- Permanent catalog deletion, not archiving. Preserve orders and receipts.
-- A durable metadata-only outbox bridges the SQL transaction and R2 deletion.
CREATE TABLE personalized_private.deleted_product_media (
 store_id uuid NOT NULL,
 object_key text NOT NULL CHECK (object_key ~ ('^vitrina-media/'||store_id::text||'/product/[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}[.](jpg|png|webp|avif)$')),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','deleting','deleted')),
 lease uuid,
 retry_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(store_id,object_key)
);
ALTER TABLE personalized_private.deleted_product_media ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON personalized_private.deleted_product_media FROM PUBLIC,anon,authenticated;
CREATE INDEX deleted_product_media_pending ON personalized_private.deleted_product_media(retry_at,store_id) WHERE state<>'deleted';

CREATE FUNCTION personalized_private.product_media_object(shop uuid, value text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT CASE WHEN normalized ~ ('^vitrina-media/'||shop::text||'/product/[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}[.](jpg|png|webp|avif)$')
 THEN normalized END FROM (
 SELECT regexp_replace(regexp_replace(regexp_replace(value,'%2f','/','gi'),
  '^https://[^/?#]+/api/media[?]key=',''),'^https://img[.]kataluu[.]com[.]br/','') AS normalized
 ) n
$fn$;
REVOKE ALL ON FUNCTION personalized_private.product_media_object(uuid,text) FROM PUBLIC,anon,authenticated;

-- Prevent stale editors from reattaching a key that is about to be removed.
-- Catalog writes and cleanup use the existing tenant advisory lock.
CREATE FUNCTION personalized_private.prevent_deleted_product_media()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE shop uuid; media text;
BEGIN
 IF tg_table_name='products' THEN
  IF tg_op='UPDATE' THEN IF new.photos IS NOT DISTINCT FROM old.photos THEN RETURN new; END IF; END IF;
  shop:=new.store_id; media:=to_jsonb(new.photos)::text;
 ELSIF tg_table_name IN ('variants','categories') THEN
  IF tg_op='UPDATE' THEN IF new.photo IS NOT DISTINCT FROM old.photo THEN RETURN new; END IF; END IF;
  shop:=new.store_id; media:=new.photo;
 ELSIF tg_table_name='stores' THEN
  IF tg_op='UPDATE' THEN
   IF new.draft IS NOT DISTINCT FROM old.draft AND new.published IS NOT DISTINCT FROM old.published THEN RETURN new; END IF;
  END IF;
  shop:=new.id; media:=coalesce(new.draft::text,'')||coalesce(new.published::text,'');
 END IF;
 media:=regexp_replace(coalesce(media,''),'%2f','/','gi');
 IF position('vitrina-media/' in media)=0 THEN RETURN new; END IF;
 PERFORM personalized_private.lock_shop(shop);
 IF EXISTS (SELECT 1 FROM personalized_private.deleted_product_media d
  WHERE d.store_id=shop AND d.state IN ('deleting','deleted') AND strpos(media,d.object_key)>0)
 THEN RAISE EXCEPTION 'PRODUCT_MEDIA_DELETED' USING errcode='23514'; END IF;
 RETURN new;
END $fn$;
REVOKE ALL ON FUNCTION personalized_private.prevent_deleted_product_media() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER deleted_product_media_guard BEFORE INSERT OR UPDATE OF photos ON public.products
 FOR EACH ROW EXECUTE FUNCTION personalized_private.prevent_deleted_product_media();
CREATE TRIGGER deleted_variant_media_guard BEFORE INSERT OR UPDATE OF photo ON public.variants
 FOR EACH ROW EXECUTE FUNCTION personalized_private.prevent_deleted_product_media();
CREATE TRIGGER deleted_category_media_guard BEFORE INSERT OR UPDATE OF photo ON public.categories
 FOR EACH ROW EXECUTE FUNCTION personalized_private.prevent_deleted_product_media();
CREATE TRIGGER deleted_store_media_guard BEFORE INSERT OR UPDATE OF draft,published ON public.stores
 FOR EACH ROW EXECUTE FUNCTION personalized_private.prevent_deleted_product_media();

-- All inputs are obtained from a verified merchant session. Clients cannot
-- call this privileged routine or supply R2 object keys.
CREATE FUNCTION public.merchant_bulk_delete_products(shop uuid, actor uuid, session_id uuid, product_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE item uuid; product public.products%ROWTYPE; variant_ids uuid[]; keys text[];
 deleted uuid[]:='{}'; blocked uuid[]:='{}'; missing uuid[]:='{}';
BEGIN
 IF cardinality(product_ids) IS NULL OR cardinality(product_ids) NOT BETWEEN 1 AND 50
  OR array_position(product_ids,NULL) IS NOT NULL
  OR cardinality(product_ids)<>(SELECT count(DISTINCT x) FROM unnest(product_ids) x)
 THEN RAISE EXCEPTION 'BULK_DELETE_INVALID' USING errcode='22023'; END IF;
 PERFORM personalized_private.lock_shop(shop);
 IF public.storefront_verify_owner_session(shop,actor,session_id) IS DISTINCT FROM true
  OR commercial_private.owner_verified(shop,actor) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'BULK_DELETE_DENIED' USING errcode='42501'; END IF;
 FOR item IN SELECT x FROM unnest(product_ids) x ORDER BY x LOOP
  SELECT * INTO product FROM public.products p WHERE p.id=item AND p.store_id=shop FOR UPDATE;
  IF NOT FOUND THEN missing:=array_append(missing,item); CONTINUE; END IF;
  SELECT coalesce(array_agg(v.id),'{}') INTO variant_ids FROM public.variants v
   WHERE v.store_id=shop AND v.product_id=item;
  -- Historical order snapshots and nonterminal AI tasks must not break.
  IF EXISTS(SELECT 1 FROM public.orders o WHERE o.store_id=shop AND
    (strpos(o.items::text,item::text)>0 OR EXISTS(SELECT 1 FROM unnest(variant_ids) v WHERE strpos(o.items::text,v::text)>0)))
   OR EXISTS(SELECT 1 FROM public.ai_bulk_items a WHERE a.store_id=shop AND a.product_id=item
    AND a.state IN ('queued','running','review','uncertain'))
  THEN blocked:=array_append(blocked,item); CONTINUE; END IF;
  SELECT coalesce(array_agg(DISTINCT k),'{}') INTO keys FROM (
    SELECT personalized_private.product_media_object(shop,url) AS k FROM unnest(product.photos) url
    UNION ALL
    SELECT personalized_private.product_media_object(shop,v.photo) FROM public.variants v
     WHERE v.store_id=shop AND v.product_id=item
  ) found_keys WHERE k IS NOT NULL;
  BEGIN
   -- Opening stock and manual adjustments belong to the removed catalog item.
   -- Keep stock-operation receipts (idempotency) and any order/return effect.
   DELETE FROM public.commerce_stock_effect_items i USING public.commerce_stock_effects e
   WHERE i.store_id=shop AND i.variant_id=ANY(variant_ids) AND e.id=i.effect_id AND e.store_id=shop
    AND e.channel='online' AND e.action IN ('receive','adjust')
    AND e.order_id IS NULL AND e.return_id IS NULL;
   DELETE FROM public.stock_adjustments a WHERE a.store_id=shop AND a.variant_id=ANY(variant_ids);
   -- Restrictive FKs for orders, returns, stock reservations and marketplaces
   -- deliberately remain. Any violation rolls back this item's entire deletion.
   DELETE FROM public.products p WHERE p.store_id=shop AND p.id=item;
   INSERT INTO personalized_private.deleted_product_media(store_id,object_key)
    SELECT shop,k FROM unnest(keys) k ON CONFLICT DO NOTHING;
   deleted:=array_append(deleted,item);
  EXCEPTION WHEN foreign_key_violation THEN
   blocked:=array_append(blocked,item);
  END;
 END LOOP;
 RETURN jsonb_build_object('deleted',to_jsonb(deleted),'blocked',to_jsonb(blocked),'missing',to_jsonb(missing));
END $fn$;
REVOKE ALL ON FUNCTION public.merchant_bulk_delete_products(uuid,uuid,uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.merchant_bulk_delete_products(uuid,uuid,uuid,uuid[]) TO service_role;

-- Claim a bounded batch only after the product transaction commits, retaining
-- shared images in other products, variants, categories, storefront and orders.
CREATE FUNCTION public.claim_deleted_product_media(shop uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE target uuid:=shop; ticket uuid:=gen_random_uuid(); candidates text[]; refs text; keys text[];
BEGIN
 IF target IS NULL THEN
  SELECT d.store_id INTO target FROM personalized_private.deleted_product_media d
   WHERE d.state<>'deleted' AND d.retry_at<=clock_timestamp() ORDER BY d.retry_at LIMIT 1;
 END IF;
 IF target IS NULL THEN RETURN jsonb_build_object('shop',NULL,'lease',NULL,'keys','[]'::jsonb,'pending',0); END IF;
 PERFORM personalized_private.lock_shop(target);
 SELECT coalesce(array_agg(q.object_key),'{}') INTO candidates FROM (
  SELECT d.object_key FROM personalized_private.deleted_product_media d
   WHERE d.store_id=target AND d.state<>'deleted' AND d.retry_at<=clock_timestamp()
   ORDER BY d.retry_at,d.object_key LIMIT 300
 ) q;
 -- One read of the tenant's current references; compare actual object keys,
 -- not original filenames, so encoded URLs and duplicate images are safe.
 SELECT regexp_replace(coalesce(string_agg(value,E'\n'),''),'%2f','/','gi') INTO refs FROM (
  SELECT to_jsonb(p.photos)::text AS value FROM public.products p WHERE p.store_id=target
  UNION ALL SELECT v.photo FROM public.variants v WHERE v.store_id=target
  UNION ALL SELECT c.photo FROM public.categories c WHERE c.store_id=target
  UNION ALL SELECT s.draft::text FROM public.stores s WHERE s.id=target
  UNION ALL SELECT s.published::text FROM public.stores s WHERE s.id=target
  UNION ALL SELECT o.items::text FROM public.orders o WHERE o.store_id=target
  UNION ALL SELECT a.original::text FROM public.ai_bulk_items a WHERE a.store_id=target
 ) all_refs;
 DELETE FROM personalized_private.deleted_product_media d WHERE d.store_id=target
  AND d.object_key=ANY(candidates) AND d.state='pending' AND strpos(refs,d.object_key)>0;
 WITH claimed AS (
  UPDATE personalized_private.deleted_product_media d
   SET state='deleting',lease=ticket,retry_at=clock_timestamp()+interval '10 minutes'
   WHERE d.store_id=target AND d.object_key=ANY(candidates) AND d.state<>'deleted'
    AND strpos(refs,d.object_key)=0 RETURNING d.object_key
 ) SELECT coalesce(array_agg(object_key),'{}') INTO keys FROM claimed;
 RETURN jsonb_build_object('shop',target,'lease',ticket,'keys',to_jsonb(keys),'pending',
  (SELECT count(*) FROM personalized_private.deleted_product_media d WHERE d.store_id=target AND d.state<>'deleted'));
END $fn$;
REVOKE ALL ON FUNCTION public.claim_deleted_product_media(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_deleted_product_media(uuid) TO service_role;

CREATE FUNCTION public.finish_deleted_product_media(shop uuid, ticket uuid, confirmed text[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 -- Keep compact key tombstones after R2 confirms physical deletion; an old
 -- unsaved editor cannot resurrect a missing image. No image bytes in SQL.
 UPDATE personalized_private.deleted_product_media d SET state='deleted',lease=NULL
  WHERE d.store_id=shop AND d.lease=ticket AND d.state='deleting' AND d.object_key=ANY(confirmed);
 UPDATE personalized_private.deleted_product_media d SET lease=NULL,retry_at=clock_timestamp()+interval '15 minutes'
  WHERE d.store_id=shop AND d.lease=ticket AND d.state='deleting';
 RETURN (SELECT count(*)::int FROM personalized_private.deleted_product_media d WHERE d.store_id=shop AND d.state<>'deleted');
END $fn$;
REVOKE ALL ON FUNCTION public.finish_deleted_product_media(uuid,uuid,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_deleted_product_media(uuid,uuid,text[]) TO service_role;
