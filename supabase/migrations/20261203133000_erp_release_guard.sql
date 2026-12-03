create function public.katalu_erp_release_marker() returns text language sql stable security definer set search_path='' as $$
 select case when to_regprocedure('public.erp_export_snapshot(uuid,uuid,text,date,date,boolean)') is not null then 'erp-20261203133000' else 'incompatible' end
$$;
revoke all on function public.katalu_erp_release_marker() from public,anon,authenticated;
grant execute on function public.katalu_erp_release_marker() to anon,authenticated,service_role;
