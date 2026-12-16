-- Preserve products when their category is deleted, without changing tenant identity.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.products DROP CONSTRAINT products_store_id_category_id_fkey, ADD CONSTRAINT products_store_id_category_id_fkey FOREIGN KEY (store_id, category_id) REFERENCES public.categories(store_id, id) ON DELETE SET NULL (category_id);
COMMIT;
