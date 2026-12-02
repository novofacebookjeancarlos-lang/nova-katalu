-- L1 / Postgres: 3 FKs sem índice de apoio no Supabase novo em 02/12/2026.
-- Não altera nem exclui dados. Reduz varreduras ao consultar ou apagar pais.
create index if not exists admin_events_actor_id_idx
  on public.admin_events(actor_id);
create index if not exists products_store_category_idx
  on public.products(store_id,category_id);
create index if not exists stock_adjustments_store_id_idx
  on public.stock_adjustments(store_id);
