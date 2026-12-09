-- Preserve the installed entitlement policy and its existing grants.
set local lock_timeout = '5s';
do $migration$
declare
  original text := pg_get_functiondef('public.commercial_operational_access(uuid,text)'::regprocedure);
  patched text;
begin
  patched := replace(original, $old$jwt_role:=current_setting('request.jwt.claim.role',true);$old$,
    $new$jwt_role:=coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
      nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role');$new$);
  if patched = original then raise exception 'Unexpected commercial access definition'; end if;
  execute patched;
end $migration$;

alter table public.products add column archived_at timestamptz,
  add constraint archived_product_is_hidden check (archived_at is null or visible is false);

create function public.merchant_archive_product(shop uuid, item uuid, archive boolean)
returns void language plpgsql security definer set search_path='' as $fn$
begin
  if auth.uid() is null or archive is null or
     commercial_private.owner_verified(shop,auth.uid()) is not true then
    raise exception 'PRODUCT_SCOPE' using errcode='42501';
  end if;
  perform personalized_private.lock_shop(shop);
  perform 1 from public.stores where id=shop for update;
  update public.products set visible=false, archived_at=case when archive then now() end
    where store_id=shop and id=item and (archived_at is null)=archive;
  if not found then raise exception 'PRODUCT_STATE_CHANGED' using errcode='40001'; end if;
end $fn$;
revoke all on function public.merchant_archive_product(uuid,uuid,boolean) from public,anon,service_role;
grant execute on function public.merchant_archive_product(uuid,uuid,boolean) to authenticated;
