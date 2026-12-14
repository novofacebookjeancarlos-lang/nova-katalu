-- DAD-03, DAD-04, SEG-03 — authenticated merchant hot paths.
-- Why: owns_store(store_id) was executed for every selected product, variant
-- and stock adjustment. For 4,491 adjustments the authenticated query took
-- 6.4 s and scanned 298,941 shared buffers (EXPLAIN ANALYZE, 2026-12-14).
-- Preserve the previous gate (control_account_allowed + ownership) but
-- evaluate both pieces once per statement via uncorrelated initplans.
-- stores_owner_unique_v1 ensures at most one store for each merchant.
-- The restrictive control_account_guard policies are left untouched.

alter policy products_owner on public.products
  using (
    (select public.control_account_allowed())
    and store_id = (select s.id from public.stores s where s.owner_id = (select auth.uid()) limit 1)
  )
  with check (
    (select public.control_account_allowed())
    and store_id = (select s.id from public.stores s where s.owner_id = (select auth.uid()) limit 1)
  );

alter policy variants_owner on public.variants
  using (
    (select public.control_account_allowed())
    and store_id = (select s.id from public.stores s where s.owner_id = (select auth.uid()) limit 1)
  )
  with check (
    (select public.control_account_allowed())
    and store_id = (select s.id from public.stores s where s.owner_id = (select auth.uid()) limit 1)
  );

alter policy categories_owner on public.categories
  using (
    (select public.control_account_allowed())
    and store_id = (select s.id from public.stores s where s.owner_id = (select auth.uid()) limit 1)
  )
  with check (
    (select public.control_account_allowed())
    and store_id = (select s.id from public.stores s where s.owner_id = (select auth.uid()) limit 1)
  );

alter policy stock_adjustments_read on public.stock_adjustments
  using (
    (select public.control_account_allowed())
    and store_id = (select s.id from public.stores s where s.owner_id = (select auth.uid()) limit 1)
  );

-- Only the 30 newest movements are shown. Avoid sorting and RLS-checking
-- every movement for stores with thousands of adjustments.
create index if not exists stock_adjustments_store_created_at_idx
  on public.stock_adjustments (store_id, created_at desc);
