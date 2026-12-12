alter table public.stores add column suspended_at timestamptz;
create table public.admin_events (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null references auth.users(id),
 store_id uuid not null references public.stores(id),
 action text not null,
 reason text not null,
 occurred_at timestamptz not null default now()
);
create index admin_events_store_date on public.admin_events(store_id,occurred_at desc);
alter table public.admin_events enable row level security;
revoke all on public.admin_events from anon,authenticated;
grant select on public.admin_events to authenticated;
create policy admin_events_read on public.admin_events for select to authenticated
using ((select public.is_platform_admin()));

create or replace function public.shop_available(store uuid) returns boolean
language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id
 where s.id=store and s.published is not null and s.suspended_at is null
 and b.status='active' and b.paid_until > (now() at time zone 'America/Sao_Paulo')::date)
$$;

create function public.control_stores() returns table (
 id uuid,slug text,email text,suspended_at timestamptz,subscription text,paid_until date
) language plpgsql stable security definer set search_path=''
as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 return query select s.id,s.slug,u.email::text,s.suspended_at,b.status,b.paid_until
 from public.stores s join auth.users u on u.id=s.owner_id
 left join public.subscriptions b on b.store_id=s.id order by s.slug;
end $$;

create function public.control_store_status(shop uuid, suspended boolean, reason text) returns void
language plpgsql security definer set search_path=''
as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 if suspended is null or coalesce(length(trim(reason)),0) not between 5 and 300
 then raise exception 'Informe o motivo, entre 5 e 300 caracteres'; end if;
 update public.stores set suspended_at=case when suspended then now() else null end
 where id=shop and (suspended_at is not null) is distinct from suspended;
 if found then
  insert into public.admin_events(actor_id,store_id,action,reason)
  values((select auth.uid()),shop,case when suspended then 'suspended' else 'reactivated' end,trim(reason));
 end if;
end $$;
revoke all on function public.control_stores(),public.control_store_status(uuid,boolean,text) from public;
grant execute on function public.control_stores(),public.control_store_status(uuid,boolean,text) to authenticated;
