-- CANDIDATO V3. Nunca habilitar cancelamento de produção nesta missão.
begin;
set local lock_timeout='5s';
create table billing_private.cancel_policy(
 environment text primary key check(environment in ('sandbox','production')),
 enabled boolean not null default false
);
insert into billing_private.cancel_policy(environment) values('sandbox'),('production');
alter table billing_private.cancel_policy enable row level security;
revoke all on billing_private.cancel_policy from public,anon,authenticated,service_role;
grant select on billing_private.cancel_policy to service_role;
create table billing_private.cancel_execution (
 contract_id uuid primary key references public.subscriptions(id),
 environment text not null, account_id uuid not null, provider_id text not null,
 lease_id uuid, lease_until timestamptz, ready_at timestamptz, ready_lease_id uuid, completed_at timestamptz,
 foreign key(environment,account_id) references billing_private.accounts(environment,account_id),
 check((lease_id is null)=(lease_until is null)),
 check(completed_at is null or lease_id is null),
 check(ready_lease_id is null or ready_at is not null)
);
alter table billing_private.cancel_execution enable row level security;
revoke all on billing_private.cancel_execution from public,anon,authenticated,service_role;
grant select on billing_private.cancel_execution to service_role;

create function public.billing_cancel_enabled(p_environment text,p_account uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from billing_private.cancel_policy p join billing_private.accounts a on a.environment=p.environment
   join public.platform_billing_environment c on c.singleton and c.environment=p.environment
   where p.environment=p_environment and a.account_id=p_account and p.enabled)
$$;
revoke all on function public.billing_cancel_enabled(text,uuid) from public,anon,authenticated;
grant execute on function public.billing_cancel_enabled(text,uuid) to service_role;

-- Legacy cancel APIs must not bypass durable execution after account cutover.
alter function public.request_upgrade_cancellation(uuid,uuid) set schema billing_private;
alter function public.confirm_upgrade_cancellation(uuid,text) set schema billing_private;
revoke all on function billing_private.request_upgrade_cancellation(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function billing_private.confirm_upgrade_cancellation(uuid,text) from public,anon,authenticated,service_role;
create function public.request_upgrade_cancellation(shop uuid,contract uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from billing_private.accounts) then raise exception 'BILLING_FENCED_CANCEL_REQUIRED';end if;
 perform billing_private.request_upgrade_cancellation(shop,contract);
end $$;
revoke all on function public.request_upgrade_cancellation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.request_upgrade_cancellation(uuid,uuid) to service_role;
create function public.confirm_upgrade_cancellation(contract uuid,provider text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from billing_private.accounts) then raise exception 'BILLING_FENCED_CANCEL_REQUIRED';end if;
 perform billing_private.confirm_upgrade_cancellation(contract,provider);
end $$;
revoke all on function public.confirm_upgrade_cancellation(uuid,text) from public,anon,authenticated;
grant execute on function public.confirm_upgrade_cancellation(uuid,text) to service_role;

-- Authorized merchant is verified by the existing server account route, not supplied by browser as a tenant choice.
create function public.billing_request_cancellation_v3(p_shop uuid,p_contract uuid,p_environment text,p_account uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin
 if not public.billing_cancel_enabled(p_environment,p_account) then raise exception 'BILLING_CANCEL_DISABLED'; end if;
 select * into s from public.subscriptions where id=p_contract and store_id=p_shop and provider_environment=p_environment
   and kind<>'plan' and provider_id is not null for update;
 if not found then raise exception 'BILLING_CANCEL_IDENTITY'; end if;
 if s.cancellation_confirmed_at is not null then return true; end if;
 if s.status='canceled' then raise exception 'BILLING_CANCEL_IDENTITY'; end if;
 update public.subscriptions set cancel_at_period_end=true,cancellation_requested_at=coalesce(cancellation_requested_at,clock_timestamp()),
   grace_until=null where id=s.id;
 -- No immediate canceled_at or deletion of payments/coverage.
 perform public.refresh_upgrade_coverage(s.id);
 return true;
end $$;
revoke all on function public.billing_request_cancellation_v3(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.billing_request_cancellation_v3(uuid,uuid,text,uuid) to service_role;

create function public.billing_claim_cancellation_v3(p_contract uuid,p_environment text,p_account uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; token uuid;
begin
 if not public.billing_cancel_enabled(p_environment,p_account) then raise exception 'BILLING_CANCEL_DISABLED'; end if;
 select * into s from public.subscriptions where id=p_contract and provider_environment=p_environment and kind<>'plan'
   and cancel_at_period_end and cancellation_requested_at is not null and cancellation_confirmed_at is null
   and provider_id is not null for update;
 if not found then return null; end if;
 insert into billing_private.cancel_execution(contract_id,environment,account_id,provider_id)
 values(s.id,p_environment,p_account,s.provider_id) on conflict(contract_id) do nothing;
 update billing_private.cancel_execution set lease_id=gen_random_uuid(),lease_until=clock_timestamp()+interval '180 seconds'
 where contract_id=s.id and provider_id=s.provider_id and environment=p_environment and account_id=p_account
   and completed_at is null and (lease_until is null or lease_until<=clock_timestamp()) returning lease_id into token;
 return token;
end $$;
revoke all on function public.billing_claim_cancellation_v3(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.billing_claim_cancellation_v3(uuid,text,uuid) to service_role;

-- All enumerated remote invoices must have a fresh, matching observation before DELETE.
-- A confirmed complete remote list is checked by server; the database never treats missing pages as absence.
create function public.billing_cancellation_ready_v3(p_contract uuid,p_environment text,p_account uuid,p_lease uuid,p_payments jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; x billing_private.cancel_execution%rowtype; invoice_snapshot jsonb; o billing_private.observations%rowtype;
begin
 if not public.billing_cancel_enabled(p_environment,p_account) then return false; end if;
 select * into s from public.subscriptions where id=p_contract and provider_environment=p_environment and kind<>'plan'
   and cancel_at_period_end and cancellation_requested_at is not null and cancellation_confirmed_at is null for update;
 if not found then return false; end if;
 select * into x from billing_private.cancel_execution where contract_id=s.id and environment=p_environment
   and account_id=p_account and provider_id=s.provider_id and lease_id=p_lease and lease_until>clock_timestamp() for update;
 if not found or x.lease_until<=clock_timestamp() then return false; end if;
 update billing_private.cancel_execution set ready_lease_id=null where contract_id=s.id;
 if p_payments is null or jsonb_typeof(p_payments)<>'array' or jsonb_array_length(p_payments)>1000 then return false; end if;
 if exists(select 1 from jsonb_array_elements(p_payments) as invoice(value)
   group by invoice.value->>'paymentId' having count(*)>1 or invoice.value->>'paymentId' is null) then return false; end if;
 for invoice_snapshot in select * from jsonb_array_elements(p_payments) loop
   select o0.* into o from billing_private.observations o0 join billing_private.jobs j on j.id=o0.job_id
    where o0.contract_id=s.id and o0.payment_id=invoice_snapshot->>'paymentId' and j.environment=p_environment and j.account_id=p_account
    order by o0.observation_sequence desc limit 1;
   if not found or o.result not in ('applied','observed') or o.adjudication_code is not null
      or o.provider_status is distinct from invoice_snapshot->>'status'
      or o.amount_cents is distinct from (invoice_snapshot->>'amountCents')::integer or o.due_on is distinct from (invoice_snapshot->>'dueDate')::date
      or o.refund_done_cents is distinct from (invoice_snapshot->>'refundDoneCents')::integer
      or o.observed_at<s.cancellation_requested_at then return false; end if;
 end loop;
 -- Missing historical invoice is not proof of absence. The candidate remains blocked on incomplete listing.
 if exists(select 1 from public.billing_charges bc where bc.entitlement_id=s.id and
   not exists(select 1 from jsonb_array_elements(p_payments) as invoice(value) where invoice.value->>'paymentId'=bc.provider_payment_id))
 then return false; end if;
 if x.lease_until<=clock_timestamp() then return false; end if;
 update billing_private.cancel_execution set ready_at=clock_timestamp(),ready_lease_id=p_lease where contract_id=s.id;
 return true;
end $$;
revoke all on function public.billing_cancellation_ready_v3(uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.billing_cancellation_ready_v3(uuid,text,uuid,uuid,jsonb) to service_role;

create function public.billing_confirm_cancellation_v3(p_contract uuid,p_environment text,p_account uuid,p_lease uuid,p_provider text,p_recovered_deleted boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; x billing_private.cancel_execution%rowtype;
begin
 if not public.billing_cancel_enabled(p_environment,p_account) then return false; end if;
 select * into s from public.subscriptions where id=p_contract and provider_environment=p_environment
   and kind<>'plan' and provider_id=p_provider and cancel_at_period_end and cancellation_requested_at is not null for update;
 if not found then return false; end if;
 select * into x from billing_private.cancel_execution where contract_id=s.id and environment=p_environment
   and account_id=p_account and provider_id=s.provider_id and lease_id=p_lease and lease_until>clock_timestamp() for update;
 if not found or x.lease_until<=clock_timestamp() or x.ready_at is null or x.ready_at<s.cancellation_requested_at
   or p_recovered_deleted is null or (not p_recovered_deleted and x.ready_lease_id is distinct from p_lease) then return false; end if;
 update public.subscriptions set cancellation_confirmed_at=coalesce(cancellation_confirmed_at,clock_timestamp()) where id=s.id;
 perform public.refresh_upgrade_coverage(s.id);
 update billing_private.cancel_execution set completed_at=clock_timestamp(),lease_id=null,lease_until=null,ready_lease_id=null where contract_id=s.id;
 return true;
end $$;
revoke all on function public.billing_confirm_cancellation_v3(uuid,text,uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.billing_confirm_cancellation_v3(uuid,text,uuid,uuid,text,boolean) to service_role;
commit;
