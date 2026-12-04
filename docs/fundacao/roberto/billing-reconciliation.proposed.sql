-- PROPOSTA V2 complementar: aplicar somente depois de billing-durable.proposed.sql
-- em banco descartável ou migração aprovada. Sem seed/credenciais reais.
begin;
set local lock_timeout='5s';
create table billing_private.scan_cursors (
 environment text not null, account_id uuid not null,
 kind text not null check(kind in ('contract','topup','known_payment')),
 last_key text not null default '',
 primary key(environment,account_id,kind),
 foreign key(environment,account_id) references billing_private.accounts(environment,account_id)
);
create table billing_private.scan_targets (
 id bigint generated always as identity primary key,
 environment text not null, account_id uuid not null,
 kind text not null check(kind in ('contract','topup','known_payment')),
 resource_key text not null,
 next_check_at timestamptz not null default now(),
 page_offset integer not null default 0 check(page_offset between 0 and 1000000),
 lease_id uuid, lease_until timestamptz,
 attempts integer not null default 0 check(attempts>=0),
 last_error_code text check(last_error_code in ('SCAN_RETRY','SCAN_UNCERTAIN','SCAN_RATE_LIMIT')),
 unique(environment,account_id,kind,resource_key),
 foreign key(environment,account_id) references billing_private.accounts(environment,account_id),
 check((lease_id is null)=(lease_until is null))
);
alter table billing_private.scan_cursors enable row level security;
alter table billing_private.scan_targets enable row level security;
revoke all on billing_private.scan_cursors,billing_private.scan_targets from public,anon,authenticated;
grant select,insert,update on billing_private.scan_cursors,billing_private.scan_targets to service_role;
grant usage,select on all sequences in schema billing_private to service_role;
create index scan_targets_ready on billing_private.scan_targets(environment,account_id,next_check_at,id);
create index scan_targets_lease on billing_private.scan_targets(lease_until) where lease_id is not null;

-- Keyset discovery advances transactionally with target creation. A missing row on
-- a page is never proof of deletion or cancellation. Recycle cursor periodically.
create function public.billing_seed_scan(p_environment text,p_account uuid,p_kind text)
returns integer language plpgsql security invoker set search_path='' as $$
declare cursor_key text; k text; n integer:=0;
begin
 if p_kind not in ('contract','topup','known_payment') or p_kind is null or not exists(
    select 1 from public.platform_billing_environment where singleton and environment=p_environment)
 then raise exception 'SCAN_INVALID'; end if;
 insert into billing_private.scan_cursors(environment,account_id,kind)
 values(p_environment,p_account,p_kind) on conflict do nothing;
 select last_key into cursor_key from billing_private.scan_cursors
 where environment=p_environment and account_id=p_account and kind=p_kind for update;
 for k in
   select resource from (
     select s.id::text resource from public.subscriptions s where p_kind='contract'
      and s.provider_environment=p_environment and (s.provider_id is not null or s.creating_since is not null)
      and s.id>case when p_kind<>'contract' or cursor_key='' then '00000000-0000-0000-0000-000000000000'::uuid else cursor_key::uuid end
     union all
     select a.id::text resource from public.ai_topups a where p_kind='topup' and a.provider_environment=p_environment
      and (a.provider_id is not null or a.attempted_at is not null)
      and a.id>case when cursor_key='' then '00000000-0000-0000-0000-000000000000'::uuid when p_kind='topup' then cursor_key::uuid else '00000000-0000-0000-0000-000000000000'::uuid end
     union all
     select c.provider_payment_id resource from public.billing_charges c join public.subscriptions s on s.id=c.entitlement_id
      where p_kind='known_payment' and s.provider_environment=p_environment and c.provider_payment_id>cursor_key
   ) resources order by resource limit 100
 loop
   insert into billing_private.scan_targets(environment,account_id,kind,resource_key)
   values(p_environment,p_account,p_kind,k) on conflict do nothing;
   cursor_key:=k;n:=n+1;
 end loop;
 update billing_private.scan_cursors set last_key=case when n<100 then '' else cursor_key end
 where environment=p_environment and account_id=p_account and kind=p_kind;
 return n;
end $$;
revoke all on function public.billing_seed_scan(text,uuid,text) from public,anon,authenticated;
grant execute on function public.billing_seed_scan(text,uuid,text) to service_role;

create function public.billing_claim_scan(p_environment text,p_account uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r billing_private.scan_targets%rowtype;
begin
 if not exists(select 1 from public.platform_billing_environment where singleton and environment=p_environment)
 then raise exception 'SCAN_INVALID'; end if;
 -- Backpressure: stop producing reconciliation jobs if the payment inbox is already busy.
 if (select count(*) from (select 1 from billing_private.jobs where environment=p_environment
    and account_id=p_account and kind='payment' and state in ('queued','processing') limit 200) pending)>=200 then return null; end if;
 if exists(select 1 from billing_private.provider_cooldown where environment=p_environment and account_id=p_account and retry_at>clock_timestamp()) then return null; end if;
 select * into r from billing_private.scan_targets where environment=p_environment and account_id=p_account
   and next_check_at<=clock_timestamp() and (lease_until is null or lease_until<=clock_timestamp())
 order by next_check_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 update billing_private.scan_targets set lease_id=gen_random_uuid(),lease_until=clock_timestamp()+interval '120 seconds'
 where id=r.id returning * into r;
 return jsonb_build_object('id',r.id::text,'kind',r.kind,'resource',r.resource_key,'offset',r.page_offset,'lease',r.lease_id);
end $$;
revoke all on function public.billing_claim_scan(text,uuid) from public,anon,authenticated;
grant execute on function public.billing_claim_scan(text,uuid) to service_role;

-- Only a verified GET response from the bound account may recover an uncertain POST.
create function public.billing_bind_recovered_subscription(p_environment text,p_account uuid,p_id bigint,p_lease uuid,p_remote jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r billing_private.scan_targets%rowtype; s public.subscriptions%rowtype; reference text;
begin
 select * into r from billing_private.scan_targets where id=p_id and environment=p_environment and account_id=p_account
   and kind='contract' and lease_id=p_lease and lease_until>clock_timestamp() for update;
 if not found or r.lease_until<=clock_timestamp() then return false; end if;
 select * into s from public.subscriptions where id=r.resource_key::uuid and provider_environment=p_environment for update;
 if not found then raise exception 'SCAN_UNCERTAIN'; end if;
 reference:=case when s.kind='plan' then 'vitrina-'||s.store_id::text else 'katalu-upgrade-'||s.id::text end;
 if p_remote->>'id' is null or p_remote->>'id' !~ '^sub_[a-zA-Z0-9_]+$'
    or s.customer_ref is null or p_remote->>'customer' is distinct from s.customer_ref
    or p_remote->>'externalReference' is distinct from reference
    or p_remote->>'customerStore' is distinct from s.store_id::text
    or p_remote->>'cycle' is distinct from 'MONTHLY' or p_remote->>'billingType' is distinct from 'PIX'
    or p_remote->>'status' is distinct from 'ACTIVE' or p_remote->>'deleted'='true'
    or (p_remote->>'amountCents')::integer is distinct from s.monthly_cents
    or s.cancellation_requested_at is not null or s.canceled_at is not null or s.status='canceled'
 then raise exception 'SCAN_UNCERTAIN'; end if;
 if s.provider_id is not null then return s.provider_id=p_remote->>'id'; end if;
 if s.creating_since is null then raise exception 'SCAN_UNCERTAIN'; end if;
 update public.subscriptions set provider_id=p_remote->>'id',creating_since=null where id=s.id and provider_id is null;
 return found;
end $$;
revoke all on function public.billing_bind_recovered_subscription(text,uuid,bigint,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.billing_bind_recovered_subscription(text,uuid,bigint,uuid,jsonb) to service_role;

-- Enqueue verified resource ids and advance cursor in the SAME fenced transaction.
-- Reconciliation always uses a new observation identity per run/lease, never ID+status.
create function public.billing_finish_scan(p_environment text,p_account uuid,p_id bigint,p_lease uuid,
 p_ids text[],p_next_offset integer,p_code text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r billing_private.scan_targets%rowtype; pay text; job_key_value text;
begin
 select * into r from billing_private.scan_targets where id=p_id and environment=p_environment
   and account_id=p_account and lease_id=p_lease and lease_until>clock_timestamp() for update;
 if not found or r.lease_until<=clock_timestamp() then return false; end if;
 if p_code is not null and p_code not in ('SCAN_RETRY','SCAN_UNCERTAIN','SCAN_RATE_LIMIT') then raise exception 'SCAN_INVALID'; end if;
 if p_code is null then
   if p_ids is null or cardinality(p_ids)>25 or p_next_offset is null or p_next_offset<0
      or p_next_offset>1000000 or (p_next_offset<>0 and p_next_offset<=r.page_offset)
      then raise exception 'SCAN_INVALID'; end if;
   foreach pay in array p_ids loop
     if pay is null or pay !~ '^pay_[a-zA-Z0-9_]{1,145}$' then raise exception 'SCAN_INVALID'; end if;
     job_key_value:='scan-v2:'||encode(sha256(convert_to(jsonb_build_array(r.id,p_lease,pay)::text,'UTF8')),'hex');
     insert into billing_private.jobs(environment,account_id,kind,job_key,event_type,payment_id)
     values(p_environment,p_account,'payment',job_key_value,'PAYMENT_RECONCILE',pay)
     on conflict(provider,environment,account_id,kind,job_key) do nothing;
   end loop;
 end if;
 update billing_private.scan_targets set lease_id=null,lease_until=null,
   page_offset=case when p_code is null then p_next_offset else page_offset end,
   attempts=case when p_code is null then 0 else least(attempts+1,20) end,
   next_check_at=clock_timestamp()+case when p_code is not null then
      make_interval(secs=>least(21600,60*power(2,least(r.attempts,8))*(0.75+random()*0.5))::double precision)
     when p_next_offset>0 then interval '1 second'
     when r.kind='topup' then interval '1 hour'
     else interval '1 day' end,
   last_error_code=p_code where id=r.id;
 return true;
end $$;
revoke all on function public.billing_finish_scan(text,uuid,bigint,uuid,text[],integer,text) from public,anon,authenticated;
grant execute on function public.billing_finish_scan(text,uuid,bigint,uuid,text[],integer,text) to service_role;
commit;
