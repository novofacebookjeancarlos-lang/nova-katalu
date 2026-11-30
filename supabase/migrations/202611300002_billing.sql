alter table public.subscriptions add column monthly_cents integer not null default 2990 check (monthly_cents>0);

create table public.billing_events (
 event_id text primary key,
 provider_payment_id text not null,
 observed_at timestamptz not null default now()
);
create table public.billing_charges (
 provider_payment_id text primary key,
 store_id uuid not null references public.subscriptions(store_id),
 amount_cents integer not null check (amount_cents>0),
 due_on date not null,
 status text not null check(status in ('pending','paid','late','reversed','canceled')),
 observed_at timestamptz not null
);
create index billing_charges_store_due on public.billing_charges(store_id,due_on);
alter table public.billing_events enable row level security;
alter table public.billing_charges enable row level security;
create policy charges_read on public.billing_charges for select to authenticated
 using (public.owns_store(store_id) or (select public.is_platform_admin()));
grant select on public.billing_charges to authenticated;
grant all on public.billing_events,public.billing_charges to service_role;

create function public.apply_billing_snapshot(
 event_key text, subscription_key text, payment_key text, amount integer,
 due date, outcome text, observation timestamptz
) returns boolean language plpgsql security definer set search_path=''
as $$
declare shop uuid; coverage date; expected integer;
begin
 select store_id,monthly_cents into shop,expected from public.subscriptions where provider_id=subscription_key for update;
 if shop is null or amount is distinct from expected then return false; end if;
 insert into public.billing_events(event_id,provider_payment_id) values(event_key,payment_key)
 on conflict do nothing;
 if not found then return true; end if;
 insert into public.billing_charges as charge values(payment_key,shop,amount,due,outcome,observation)
 on conflict(provider_payment_id) do update set status=excluded.status, observed_at=excluded.observed_at
 where charge.store_id=excluded.store_id and charge.observed_at<=excluded.observed_at
 and (charge.status not in ('paid','reversed') or excluded.status='reversed' or (charge.status='paid' and excluded.status='paid'));
 select max((due_on+interval '1 month')::date) into coverage
 from public.billing_charges where store_id=shop and status='paid';
 update public.subscriptions set paid_until=coverage,status=case
 when canceled_at is not null then 'canceled'
 when coverage>(now() at time zone 'America/Sao_Paulo')::date then 'active'
 when coverage is not null then 'suspended'
 when exists(select 1 from public.billing_charges where store_id=shop and status='late') then 'late'
 else 'pending' end where store_id=shop;
 return true;
end $$;
revoke all on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) from public;
grant execute on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) to service_role;

alter table public.subscriptions add column creating_since timestamptz;
alter table public.subscriptions add column customer_ref text;
