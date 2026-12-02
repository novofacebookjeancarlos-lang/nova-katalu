-- L1 / Postgres: 3 FKs sem índice de apoio no Supabase novo em 02/12/2026.
-- Não altera nem exclui dados. Reduz varreduras ao consultar ou apagar pais.
create index if not exists admin_events_actor_id_idx
  on public.admin_events(actor_id);
create index if not exists products_store_category_idx
  on public.products(store_id,category_id);
create index if not exists stock_adjustments_store_id_idx
  on public.stock_adjustments(store_id);

-- Identificador público, imutável e sem dados sensíveis para o preflight de deploy.
-- Só passa a existir depois da aplicação bem-sucedida das migrações da release.
create or replace function public.katalu_release_marker()
returns text language sql immutable set search_path=''
as $function$ select 'paid-20261202120007'::text $function$;
revoke all on function public.katalu_release_marker() from public;
grant execute on function public.katalu_release_marker() to anon,authenticated;
