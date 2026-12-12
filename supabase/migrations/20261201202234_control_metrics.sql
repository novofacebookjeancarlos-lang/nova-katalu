-- Indicadores globais, sem depender de listagens limitadas na interface.
-- Restrito ao papel interno da plataforma; jamais concede acesso de lojistas.
create function public.control_metrics()
returns table (
  stores_total bigint,
  subscriptions_active bigint,
  paid_revenue_30d_cents bigint,
  paid_charges_30d bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise insufficient_privilege;
  end if;

  return query
  select
    (select count(*) from public.stores),
    (select count(*)
     from public.stores s
     join public.subscriptions b on b.store_id=s.id
     where s.suspended_at is null
       and b.status='active'
       and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date),
    (select coalesce(sum(c.amount_cents),0)::bigint
     from public.billing_charges c
     where c.status='paid'
       and c.observed_at >= now() - interval '30 days'
       and c.observed_at <= now()),
    (select count(*)
     from public.billing_charges c
     where c.status='paid'
       and c.observed_at >= now() - interval '30 days'
       and c.observed_at <= now());
end $$;

revoke all on function public.control_metrics() from public;
grant execute on function public.control_metrics() to authenticated;
