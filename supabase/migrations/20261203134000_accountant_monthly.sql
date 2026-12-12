-- Monthly accountant delivery: revocable consent, one report per month, private snapshots.
create table public.erp_accountant_settings(
 store_id uuid primary key references public.stores(id) on delete cascade,
 actor_id uuid not null references auth.users(id),
 recipient text not null check(length(recipient) between 3 and 254),
 include_people boolean not null default false,
 enabled boolean not null default false,
 consent_version uuid not null default gen_random_uuid(),
 consent_at timestamptz not null default now()
);
create table public.erp_monthly_reports(
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete cascade,
 consent_version uuid not null,
 period date not null check(extract(day from period)=1),
 recipient text not null,
 include_people boolean not null,
 finance jsonb, orders jsonb,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '7 days',
 attempts integer not null default 0,
 first_attempt_at timestamptz,
 next_attempt_at timestamptz not null default now(),
 sent_at timestamptz,
 provider_id text,
 unique(store_id,period)
);
create index erp_accountant_enabled_idx on public.erp_accountant_settings(store_id) where enabled;
create index erp_monthly_queue_idx on public.erp_monthly_reports(next_attempt_at) where sent_at is null;
create index erp_monthly_cleanup_idx on public.erp_monthly_reports(expires_at) where finance is not null;
alter table public.erp_accountant_settings enable row level security;
alter table public.erp_monthly_reports enable row level security;
revoke all on public.erp_accountant_settings,public.erp_monthly_reports from public,anon,authenticated;
grant select,insert,update,delete on public.erp_accountant_settings,public.erp_monthly_reports to service_role;

create function public.erp_accountant_consent(shop uuid,actor uuid,email text,people boolean,enabled_now boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.stores where id=shop and owner_id=actor) then raise exception 'ERP_ACCESS'; end if;
 if enabled_now is null or people is null then raise exception 'ERP_CONSENT'; end if;
 if enabled_now then
  if not public.upgrade_entitlement_allowed(shop,'erp_export') then raise exception 'ERP_ACCESS'; end if;
  if email is null or length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'ERP_CONSENT'; end if;
  insert into public.erp_accountant_settings(store_id,actor_id,recipient,include_people,enabled)
   values(shop,actor,lower(trim(email)),people,true)
   on conflict(store_id) do update set actor_id=excluded.actor_id,recipient=excluded.recipient,
   include_people=excluded.include_people,enabled=true,consent_at=now(),consent_version=gen_random_uuid();
 else
  update public.erp_accountant_settings set enabled=false,consent_version=gen_random_uuid() where store_id=shop;
 end if;
 -- Immediately revoke links issued under a previous consent. Keep audit metadata only.
 update public.erp_monthly_reports set expires_at=least(expires_at,now()),finance=null,orders=null
  where store_id=shop and expires_at>now();
end $$;

create function public.erp_prepare_monthly(batch_size integer default 5)
returns integer language plpgsql security invoker set search_path='' as $$
declare cfg public.erp_accountant_settings%rowtype; first_day date; last_day date; made integer:=0;
begin
 if batch_size is null or batch_size not between 1 and 10 then raise exception 'ERP_LIMIT'; end if;
 first_day:=(date_trunc('month',now() at time zone 'America/Sao_Paulo')-interval '1 month')::date;
 last_day:=(first_day+interval '1 month')::date-1;
 for cfg in select c.* from public.erp_accountant_settings c
   where c.enabled and public.upgrade_entitlement_allowed(c.store_id,'erp_export')
    and not exists(select 1 from public.erp_monthly_reports r where r.store_id=c.store_id and r.period=first_day)
   order by c.store_id limit batch_size for update of c skip locked
 loop
  begin
   insert into public.erp_monthly_reports(store_id,consent_version,period,recipient,include_people,finance,orders)
   values(cfg.store_id,cfg.consent_version,first_day,cfg.recipient,cfg.include_people,
    public.erp_export_snapshot(cfg.store_id,cfg.actor_id,'finance',first_day,last_day,false),
    public.erp_export_snapshot(cfg.store_id,cfg.actor_id,'orders',first_day,last_day,cfg.include_people))
   on conflict(store_id,period) do nothing;
   if found then made:=made+1; end if;
  exception when others then
   -- Skip bounded/invalid reports without sending an incomplete file or blocking other tenants.
   continue;
  end;
 end loop;
 return made;
end $$;

create function public.erp_claim_monthly()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare report public.erp_monthly_reports%rowtype;
begin
 select r.* into report from public.erp_monthly_reports r join public.erp_accountant_settings c on c.store_id=r.store_id
 where r.sent_at is null and r.expires_at>now() and r.finance is not null and r.orders is not null
  and r.next_attempt_at<=now() and r.attempts<5
  and (r.first_attempt_at is null or r.first_attempt_at>now()-interval '23 hours')
  and c.enabled and c.consent_version=r.consent_version and c.recipient=r.recipient
  and public.upgrade_entitlement_allowed(r.store_id,'erp_export')
 order by r.next_attempt_at,r.id limit 1 for update of r skip locked;
 if not found then return null; end if;
 update public.erp_monthly_reports set attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),
  next_attempt_at=now()+interval '10 minutes' where id=report.id;
 return jsonb_build_object('id',report.id,'recipient',report.recipient,'period',report.period,
  'expiresAt',report.expires_at,'finance',report.finance,'ordersCount',report.orders->>'count');
end $$;

create function public.erp_monthly_download(report_id uuid,report_kind text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select case when report_kind='finance' then r.finance when report_kind='orders' then r.orders else null end
 from public.erp_monthly_reports r join public.erp_accountant_settings c on c.store_id=r.store_id
 where r.id=report_id and r.expires_at>now() and c.enabled and c.consent_version=r.consent_version
 and c.recipient=r.recipient and public.upgrade_entitlement_allowed(r.store_id,'erp_export')
$$;
create function public.erp_monthly_cleanup()
returns integer language plpgsql security invoker set search_path='' as $$
declare changed integer;
begin
 with due as (select id from public.erp_monthly_reports where expires_at<=now() and finance is not null
 order by expires_at limit 100 for update skip locked)
 update public.erp_monthly_reports r set finance=null,orders=null from due where r.id=due.id;
 get diagnostics changed=row_count;return changed;
end $$;
revoke all on function public.erp_accountant_consent(uuid,uuid,text,boolean,boolean),public.erp_prepare_monthly(integer),
 public.erp_claim_monthly(),public.erp_monthly_download(uuid,text),public.erp_monthly_cleanup() from public,anon,authenticated;
grant execute on function public.erp_accountant_consent(uuid,uuid,text,boolean,boolean),public.erp_prepare_monthly(integer),
 public.erp_claim_monthly(),public.erp_monthly_download(uuid,text),public.erp_monthly_cleanup() to service_role;
