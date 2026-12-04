-- SEG-02, SEG-05, SEG-12. Asaas event recovery keeps references and timestamps only.
create table control_private.asaas_webhook_retries (
 environment text not null check(environment in ('production','sandbox')),
 payment_id text not null check(payment_id ~ '^pay_[a-zA-Z0-9_]{1,145}$'),
 observed_at timestamptz not null,
 resolved boolean not null,
 primary key(environment,payment_id)
);
alter table control_private.asaas_webhook_retries enable row level security;
revoke all on control_private.asaas_webhook_retries from public,anon,authenticated,service_role;

create function public.track_asaas_webhook_retry(
 billing_environment text, payment text, observation timestamptz, recovered boolean
) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.platform_billing_environment c where c.singleton and c.environment=billing_environment) then return;end if;
 if recovered then
  update control_private.asaas_webhook_retries set observed_at=observation,resolved=true
  where environment=billing_environment and payment_id=payment and observed_at<=observation;
 else
  insert into control_private.asaas_webhook_retries as retry values(billing_environment,payment,observation,false)
  on conflict(environment,payment_id) do update set observed_at=excluded.observed_at,resolved=false
  where retry.observed_at<excluded.observed_at;
 end if;
end $$;
revoke all on function public.track_asaas_webhook_retry(text,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.track_asaas_webhook_retry(text,text,timestamptz,boolean) to service_role;

create function public.control_billing_reconciliation(page_number integer, queue_filter text default 'all')
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 if coalesce(page_number,0) not between 1 and 10000 or coalesce(queue_filter,'') not in ('all','webhook','pending','release')
 then raise exception 'Filtro inválido';end if;
 return (
  with context as (
   select environment,(now() at time zone 'America/Sao_Paulo')::date as today
   from public.platform_billing_environment where singleton
  ), charges as (
   select ch.*,s.slug,b.provider_id
   from context cfg join public.subscriptions b on b.provider_environment=cfg.environment and b.provider_id is not null
   join public.billing_charges ch on ch.entitlement_id=b.id and ch.store_id=b.store_id
   join public.stores s on s.id=ch.store_id
  ), items as (
   select e.payment_id as id,'webhook'::text as reason,e.payment_id,c.slug,c.status,c.amount_cents,c.due_on,
    e.observed_at as attention_since,c.provider_payment_id is not null as can_reconcile,1 as priority
   from context cfg join control_private.asaas_webhook_retries e on e.environment=cfg.environment and not e.resolved
   left join charges c on c.provider_payment_id=e.payment_id
   where c.observed_at is null or c.observed_at<=e.observed_at
   union all
   select ch.provider_payment_id,'pending',ch.provider_payment_id,ch.slug,ch.status,ch.amount_cents,ch.due_on,
    ch.due_on::timestamp at time zone 'America/Sao_Paulo',true,3
   from charges ch cross join context cfg
   where ch.status in ('pending','late') and ch.due_on<cfg.today
   union all
   select coalesce(paid.provider_payment_id,'contract:'||b.id::text),'release',paid.provider_payment_id,s.slug,
    paid.status,paid.amount_cents,paid.due_on,coalesce(paid.observed_at,st.updated_at),
    paid.provider_payment_id is not null,2
   from context cfg join public.subscriptions b on b.provider_environment=cfg.environment and b.kind='plan'
   join public.personalized_contract_state st on st.contract_id=b.id and st.store_id=b.store_id
   join public.stores s on s.id=b.store_id
   left join lateral (
    select ch.provider_payment_id,ch.status,ch.amount_cents,ch.due_on,ch.observed_at
    from public.billing_charges ch where ch.entitlement_id=b.id and ch.store_id=s.id and ch.status='paid'
     and (ch.due_on+interval '1 month')::date-1>=cfg.today
    order by ch.due_on desc,ch.observed_at desc limit 1
   ) paid on true
   where s.suspended_at is null and b.canceled_at is null and b.status<>'canceled'
    and not exists(select 1 from control_private.account_blocks a where a.user_id=s.owner_id)
    and ((paid.provider_payment_id is not null
      and personalized_private.billing_state(s.id) in ('preparing','support_locked','grace_public','grace_panel','unavailable'))
     or (st.updated_at<=now()-interval '2 hours' and personalized_private.billing_state(s.id)='preparing'))
  ), filtered as materialized (
   select distinct on(i.id) i.* from items i
   where queue_filter='all' or i.reason=queue_filter order by i.id,i.priority
  )
  select jsonb_build_object('total',(select count(*) from filtered),'rows',coalesce((
   select jsonb_agg(to_jsonb(page) order by page.priority,page.attention_since,page.id) from (
    select * from filtered order by priority,attention_since,id limit 30 offset ((page_number-1)*30)
   ) page
  ),'[]'::jsonb))
 );
end $$;
revoke all on function public.control_billing_reconciliation(integer,text) from public,anon;
grant execute on function public.control_billing_reconciliation(integer,text) to authenticated;
