-- Release guard: verify full schema without exposing commercial records.
-- The compatibility index stays until separately authorized commercial activation.
create function public.katalu_upgrades_release_marker()
returns text language sql stable security definer set search_path='' as $$
 select case when to_regclass('public.addon_catalog') is not null
  and to_regclass('public.store_custom_domains') is not null
  and to_regclass('public.ai_bulk_batches') is not null
  and to_regclass('public.google_feed_settings') is not null
  and to_regclass('public.subscriptions_legacy_store_unique') is not null
  and not exists(select 1 from public.addon_catalog where public_sale_enabled)
  then 'upgrades-20261203131000' else 'incompatible' end
$$;
revoke all on function public.katalu_upgrades_release_marker() from public,anon,authenticated;
grant execute on function public.katalu_upgrades_release_marker() to anon,authenticated,service_role;
