
create or replace function public.submit_catalog_order(shop uuid, request_key uuid, customer_name text, customer_phone text, basket jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare phone text; oid uuid; cid uuid; saved_phone text;
begin
 phone:=regexp_replace(coalesce(customer_phone,''),'[^0-9]','','g');
 if length(phone) in (10,11) then phone:='55'||phone; end if;
 if phone !~ '^[0-9]{12,15}$' or length(trim(coalesce(customer_name,''))) not between 2 and 120 then
   raise exception 'Informe nome e WhatsApp válido com DDD';
 end if;
 -- Existing public entry point validates the catalog, available stock and request id.
 oid:=public.submit_order(shop,request_key,'whatsapp',customer_name,basket);
 select o.buyer_phone into saved_phone from public.orders o where o.id=oid and o.store_id=shop for update;
 if saved_phone is not null then return oid; end if;
 perform pg_advisory_xact_lock(hashtextextended(shop::text||':'||phone,1));
 select c.id into cid from public.customers c where c.store_id=shop and
   (c.phone=phone or (left(phone,2)='55' and length(phone) in (12,13) and c.phone=substr(phone,3)))
 order by (c.phone=phone) desc,c.created_at,c.id limit 1;
 if cid is null then
   insert into public.customers(store_id,name,phone) values(shop,trim(customer_name),phone)
   on conflict(store_id,phone) do update set phone=excluded.phone returning id into cid;
 end if;
 update public.orders o set customer_id=cid,buyer_phone=phone where o.id=oid and o.store_id=shop and o.channel='whatsapp';
 return oid;
end $$;
revoke all on function public.submit_catalog_order(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.submit_catalog_order(uuid,uuid,text,text,jsonb) to anon,authenticated;

create table if not exists public.catalog_expenses (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete cascade,
 description text not null check(length(trim(description)) between 1 and 160),
 amount_cents bigint not null check(amount_cents between 1 and 999999999999),
 due_date date not null,
 paid_date date,
 created_at timestamptz not null default now(),
 check(paid_date is null or paid_date <= (now() at time zone 'America/Sao_Paulo')::date)
);
create index if not exists catalog_expenses_store_due on public.catalog_expenses(store_id,due_date,id);
create index if not exists catalog_expenses_store_paid on public.catalog_expenses(store_id,paid_date);
alter table public.catalog_expenses enable row level security;
revoke all on public.catalog_expenses from public,anon,authenticated;
grant select,insert,update,delete on public.catalog_expenses to authenticated;
drop policy if exists catalog_expenses_owner on public.catalog_expenses;
create policy catalog_expenses_owner on public.catalog_expenses for all to authenticated using (public.owns_store(store_id)) with check (public.owns_store(store_id));

create or replace function public.catalog_finance_summary(shop uuid,start_date date,end_date date)
returns table(revenue_cents bigint,sale_count bigint,paid_expenses_cents bigint,open_cents bigint,overdue_cents bigint)
language sql stable set search_path='' as $$
 select
 coalesce((select sum(o.total_cents) from public.orders o where o.store_id=shop and o.channel='whatsapp' and o.status='requested' and o.confirmed_at is not null and (o.confirmed_at at time zone 'America/Sao_Paulo')::date between start_date and end_date),0)::bigint,
 (select count(*) from public.orders o where o.store_id=shop and o.channel='whatsapp' and o.status='requested' and o.confirmed_at is not null and (o.confirmed_at at time zone 'America/Sao_Paulo')::date between start_date and end_date),
 coalesce((select sum(e.amount_cents) from public.catalog_expenses e where e.store_id=shop and e.paid_date between start_date and end_date),0)::bigint,
 coalesce((select sum(e.amount_cents) from public.catalog_expenses e where e.store_id=shop and e.paid_date is null),0)::bigint,
 coalesce((select sum(e.amount_cents) from public.catalog_expenses e where e.store_id=shop and e.paid_date is null and e.due_date < (now() at time zone 'America/Sao_Paulo')::date),0)::bigint
 where public.owns_store(shop) and start_date<=end_date
$$;
revoke all on function public.catalog_finance_summary(uuid,date,date) from public,anon,authenticated;
grant execute on function public.catalog_finance_summary(uuid,date,date) to authenticated;
;
