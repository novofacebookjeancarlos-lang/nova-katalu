create or replace function public.katalu_erp_release_marker() returns text language sql stable security definer set search_path='' as $$
 select case when to_regprocedure('public.erp_export_snapshot(uuid,uuid,text,date,date,boolean)') is not null
 and to_regprocedure('public.erp_monthly_download(uuid,text)') is not null
 and to_regprocedure('public.bling_import_simple(uuid,uuid,uuid,text[])') is not null
 and to_regclass('public.erp_accountant_settings') is not null
 and to_regclass('public.bling_connections') is not null
 and to_regprocedure('public.claim_upgrade_email(text)') is not null
 then 'erp-20261203135100' else 'incompatible' end
$$;
revoke all on function public.katalu_erp_release_marker() from public,anon,authenticated;
grant execute on function public.katalu_erp_release_marker() to anon,authenticated,service_role;
