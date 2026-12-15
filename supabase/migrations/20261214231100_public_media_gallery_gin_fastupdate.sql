-- Preserve the applied authority migration and enable GIN pending-list writes.
SET LOCAL lock_timeout = '5s';
ALTER INDEX public.media_lookup_product_gallery_idx SET (fastupdate = on);
