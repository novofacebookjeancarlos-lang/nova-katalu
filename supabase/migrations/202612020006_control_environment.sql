-- Métricas e cobranças da produção jamais somam receita simulada do Asaas Sandbox.
-- SEG-04 / PAG-02. Todas as consultas exigem admin com MFA aal2.
create or replace function public.control_metrics()
returns table(stores_total bigint, subscriptions_active bigint,
  paid_revenue_30d_cents bigint, paid_charges_30d bigint)
language plpgsql stable security definer set search_path=''
as $function$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 return query select
  (select count(*) from public.stores),
  (select count(*) from public.stores s join public.subscriptions b on b.store_id=s.id
    join public.platform_billing_environment cfg on cfg.singleton=true
    where s.suspended_at is null and b.status='active'
      and b.provider_environment=cfg.environment
      and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date),
  (select coalesce(sum(c.amount_cents),0)::bigint
    from public.billing_charges c
    join public.subscriptions b on b.store_id=c.store_id
    join public.platform_billing_environment cfg on cfg.singleton=true
    where b.provider_environment=cfg.environment and c.status='paid'
      and c.observed_at between now()-interval '30 days' and now()),
  (select count(*) from public.billing_charges c
    join public.subscriptions b on b.store_id=c.store_id
    join public.platform_billing_environment cfg on cfg.singleton=true
    where b.provider_environment=cfg.environment and c.status='paid'
      and c.observed_at between now()-interval '30 days' and now());
end $function$;
revoke all on function public.control_metrics() from public;
grant execute on function public.control_metrics() to authenticated;

create function public.control_charges()
returns table(provider_payment_id text, store_id uuid,
  amount_cents integer, status text, due_on date)
language plpgsql stable security definer set search_path=''
as $function$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 return query
  select c.provider_payment_id,c.store_id,c.amount_cents,c.status,c.due_on
  from public.billing_charges c
  join public.subscriptions b on b.store_id=c.store_id
  join public.platform_billing_environment cfg on cfg.singleton=true
  where b.provider_environment=cfg.environment
  order by c.due_on desc,c.provider_payment_id limit 200;
end $function$;
revoke all on function public.control_charges() from public;
grant execute on function public.control_charges() to authenticated;

create or replace function public.control_stores()
returns table(id uuid,slug text,email text,suspended_at timestamptz,
  subscription text,paid_until date)
language plpgsql stable security definer set search_path=''
as $function$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 return query
  select s.id,s.slug,u.email::text,s.suspended_at,
   case when b.provider_environment=cfg.environment then b.status
     when b.store_id is not null then 'suspended' else null end,
   b.paid_until
  from public.stores s join auth.users u on u.id=s.owner_id
  left join public.subscriptions b on b.store_id=s.id
  left join public.platform_billing_environment cfg on cfg.singleton=true
  order by s.slug;
end $function$;
revoke all on function public.control_stores() from public;
grant execute on function public.control_stores() to authenticated;
