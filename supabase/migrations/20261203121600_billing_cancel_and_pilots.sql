create function public.request_upgrade_cancellation(shop uuid, contract uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
  update public.subscriptions set cancel_at_period_end=true,
    cancellation_requested_at=coalesce(cancellation_requested_at,now()),grace_until=null
  where id=contract and store_id=shop and kind<>'plan'
    and provider_environment='sandbox' and provider_id is not null and status<>'canceled';
  if not found then raise exception 'Contrato não cancelável'; end if;
  perform public.refresh_upgrade_coverage(contract);
end $$;
revoke all on function public.request_upgrade_cancellation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.request_upgrade_cancellation(uuid,uuid) to service_role;

create function public.confirm_upgrade_cancellation(contract uuid, provider text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  update public.subscriptions set cancellation_confirmed_at=coalesce(cancellation_confirmed_at,now())
    where id=contract and provider_id=provider and provider_environment='sandbox'
    and kind<>'plan' and cancellation_requested_at is not null;
  if not found then raise exception 'Cancelamento não solicitado'; end if;
  perform public.refresh_upgrade_coverage(contract);
end $$;
revoke all on function public.confirm_upgrade_cancellation(uuid,text) from public,anon,authenticated;
grant execute on function public.confirm_upgrade_cancellation(uuid,text) to service_role;

create function public.control_upgrade_overview(shop uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
  if not public.is_platform_admin() then raise insufficient_privilege; end if;
  if not exists(select 1 from public.stores where id=shop) then raise exception 'Loja inexistente'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'kind',a.kind,'name',a.name,'featureEnabled',a.feature_enabled,
    'saleEnabled',a.public_sale_enabled,'monthlyCents',a.monthly_cents,
    'status',s.status,'paidUntil',s.paid_until,'renewalDue',s.renewal_due_on,
    'contractCents',s.monthly_cents,'pilotExpiresAt',p.expires_at,
    'allowed',public.upgrade_entitlement_allowed(shop,a.kind)
  ) order by a.kind),'[]') from public.addon_catalog a
  left join public.subscriptions s on s.store_id=shop and s.kind=a.kind and s.status<>'canceled'
  left join public.store_addon_pilots p on p.store_id=shop and p.kind=a.kind);
end $$;
revoke all on function public.control_upgrade_overview(uuid) from public,anon,authenticated;
grant execute on function public.control_upgrade_overview(uuid) to authenticated;

create function public.control_upgrade_pilot(shop uuid, requested_kind text, days integer, reason text)
returns void language plpgsql security definer set search_path=''
as $$
declare actor uuid:=auth.uid();
begin
  if not public.is_platform_admin() or actor is null then raise insufficient_privilege; end if;
  if days is null or days<0 or days>30 or reason is null or length(trim(reason)) not between 3 and 500
    then raise exception 'Informe motivo e prazo de 0 a 30 dias'; end if;
  if not exists(select 1 from public.addon_catalog where kind=requested_kind) then raise exception 'Upgrade inválido'; end if;
  if days>0 then
    if not public.store_access_allowed(shop) then raise exception 'Plano base não elegível'; end if;
    if not exists(select 1 from public.addon_catalog where kind=requested_kind and feature_enabled)
      then raise exception 'Recurso ainda não habilitado para piloto'; end if;
    insert into public.store_addon_pilots(store_id,kind,expires_at,granted_by,reason)
      values(shop,requested_kind,now()+make_interval(days=>days),actor,trim(reason))
      on conflict(store_id,kind) do update set expires_at=excluded.expires_at,
        granted_by=excluded.granted_by,reason=excluded.reason;
  else
    delete from public.store_addon_pilots where store_id=shop and kind=requested_kind;
  end if;
  insert into public.admin_events(store_id,actor_id,action,reason)
    values(shop,actor,case when days=0 then 'upgrade_pilot_revoked' else 'upgrade_pilot_granted' end,
      requested_kind||': '||trim(reason));
end $$;
revoke all on function public.control_upgrade_pilot(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.control_upgrade_pilot(uuid,text,integer,text) to authenticated;
