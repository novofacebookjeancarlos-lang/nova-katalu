-- Control P0: persistent account restrictions, session revocation, directory and audit.
create table if not exists control_private.account_blocks (
 user_id uuid primary key references auth.users(id) on delete cascade,
 actor_id uuid not null references auth.users(id),
 reason text not null check(length(reason) between 5 and 300),
 blocked_at timestamptz not null default now()
);
create table if not exists control_private.revoked_account_sessions (
 session_id uuid primary key, user_id uuid not null, revoked_at timestamptz not null default now()
);
create table if not exists control_private.account_operations (
 id uuid primary key default gen_random_uuid(), actor_id uuid not null, target_id uuid,
 action text not null, reason text not null check(length(reason) between 5 and 300),
 outcome text not null check(outcome in ('requested','completed','failed')), occurred_at timestamptz not null default now()
);
create index if not exists account_operations_date_idx on control_private.account_operations(occurred_at desc,id desc);
alter table control_private.account_blocks enable row level security;
alter table control_private.revoked_account_sessions enable row level security;
alter table control_private.account_operations enable row level security;
revoke all on control_private.account_blocks,control_private.revoked_account_sessions,control_private.account_operations from public,anon,authenticated;

create or replace function public.control_account_allowed() returns boolean
language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null
 and not exists(select 1 from control_private.account_blocks b where b.user_id=(select auth.uid()))
 and not exists(select 1 from auth.users u where u.id=(select auth.uid()) and coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
 and not exists(select 1 from control_private.revoked_account_sessions r where r.user_id=(select auth.uid()) and r.session_id::text=(select auth.jwt()->>'session_id'))
$$;
revoke all on function public.control_account_allowed() from public,anon;
grant execute on function public.control_account_allowed() to authenticated,service_role;
create or replace function public.owns_store(store uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.control_account_allowed() and exists(select 1 from public.stores s where s.id=store and s.owner_id=(select auth.uid()))
$$;
create or replace function public.has_store_role(shop uuid,accepted_roles text[]) returns boolean language sql stable security definer set search_path='' as $$
 select public.control_account_allowed() and exists(select 1 from public.store_members m where m.store_id=shop and m.user_id=(select auth.uid()) and m.role=any(accepted_roles))
$$;
create or replace function public.has_platform_admin_membership() returns boolean language sql stable security definer set search_path='' as $$
 select public.control_account_allowed() and exists(select 1 from public.platform_admins a where a.user_id=(select auth.uid()))
$$;
-- Restrictive, not permissive: these policies can never grant access. Service role and anonymous catalog remain unchanged.
do $$
declare t record;
begin
 for t in select schemaname,tablename from pg_catalog.pg_tables where schemaname='public' and rowsecurity loop
  execute format('create policy control_account_guard on %I.%I as restrictive for all to authenticated using ((select public.control_account_allowed())) with check ((select public.control_account_allowed()))',t.schemaname,t.tablename);
 end loop;
end $$;
create or replace function public.store_access_allowed(shop uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.stores st join control_private.account_blocks ab on ab.user_id=st.owner_id where st.id=shop)
 and (public.personalized_trial_access(shop) or exists(
    select 1 from public.stores s
    join public.subscriptions b on b.store_id=s.id and b.kind='plan'
    join public.platform_billing_environment cfg on cfg.singleton=true
    where s.id=shop and s.suspended_at is null
      and b.status='active' and b.provider_id is not null
      and b.provider_environment=cfg.environment
      and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
      and exists(select 1 from public.billing_charges c
        where c.entitlement_id=b.id and c.store_id=s.id and c.status='paid'
        and ((c.due_on + interval '1 month')::date - 1)>=(now() at time zone 'America/Sao_Paulo')::date)))
$$;

create or replace function public.control_accounts(search_text text default '', filter_status text default '', page_number integer default 1) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 if page_number not between 1 and 100000 or length(coalesce(search_text,''))>254 or coalesce(filter_status,'') not in ('','with_store','without_store','active','expired','blocked','admin','pending') then raise exception 'Filtro inválido'; end if;
 with base as (
 select u.id,u.email::text email,coalesce(to_jsonb(u)->'raw_user_meta_data'->>'full_name','') name,
 to_jsonb(u)->>'created_at' created_at,to_jsonb(u)->>'last_sign_in_at' last_sign_in_at,
 (to_jsonb(u)->>'email_confirmed_at') is not null confirmed,
 exists(select 1 from public.platform_admins a where a.user_id=u.id) administrator,
 (ab.user_id is not null or coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false)) blocked,
 ab.reason block_reason,s.id store_id,s.slug,s.sales_mode,s.suspended_at,
 b.status subscription,b.paid_until,b.monthly_cents,b.provider_environment,
 case when s.id is null then 'without_store'
 when s.suspended_at is not null then 'suspended'
 when public.store_access_allowed(s.id) then 'active'
 when b.paid_until < (now() at time zone 'America/Sao_Paulo')::date or b.status in ('late','expired','canceled') then 'expired'
 else 'pending' end store_status,
 (select count(*) from auth.sessions ss where ss.user_id=u.id) sessions
 from auth.users u left join public.stores s on s.owner_id=u.id
 left join public.subscriptions b on b.store_id=s.id and b.kind='plan'
 left join control_private.account_blocks ab on ab.user_id=u.id
 where (to_jsonb(u)->>'deleted_at') is null
 ), filtered as (
 select * from base where (coalesce(search_text,'')='' or strpos(lower(concat_ws(' ',email,name,slug)),lower(trim(search_text)))>0)
 and (coalesce(filter_status,'')='' or (filter_status='with_store' and store_id is not null) or (filter_status='without_store' and store_id is null)
 or (filter_status='blocked' and blocked) or (filter_status='admin' and administrator) or (filter_status in ('active','expired','pending') and store_status=filter_status and not blocked))
 ), paged as (select * from filtered order by created_at desc nulls last,id limit 30 offset (page_number-1)*30)
 select jsonb_build_object('total',(select count(*) from filtered),'counts',(select jsonb_build_object('all',count(*),'with_store',count(*) filter(where store_id is not null),'without_store',count(*) filter(where store_id is null),'blocked',count(*) filter(where blocked)) from base),'rows',coalesce((select jsonb_agg(to_jsonb(paged)) from paged),'[]'::jsonb)) into result;
 return result;
end $$;
create or replace function public.control_assert_account(target uuid, require_no_store boolean default false) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() or target=(select auth.uid()) or exists(select 1 from public.platform_admins a where a.user_id=target) then raise insufficient_privilege; end if;
 if not exists(select 1 from auth.users u where u.id=target) then raise exception 'Conta não encontrada'; end if;
 if require_no_store and exists(select 1 from public.stores s where s.owner_id=target) then raise exception 'Conta possui loja vinculada'; end if;
 return true;
end $$;
create or replace function public.control_account_log(target uuid,operation text,reason text,outcome text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() or operation not in ('invite','edit_name','edit_email','reset_password','suspend','reactivate','revoke_sessions','delete','reconcile_payment','edit_store') or outcome not in ('requested','completed','failed') or coalesce(length(trim(reason)),0) not between 5 and 300 then raise insufficient_privilege; end if;
 insert into control_private.account_operations(actor_id,target_id,action,reason,outcome) values((select auth.uid()),target,operation,trim(reason),outcome);
end $$;
create or replace function public.control_account_security(target uuid,operation text,reason text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.control_assert_account(target,false);
 if operation not in ('suspend','reactivate','revoke_sessions') or coalesce(length(trim(reason)),0) not between 5 and 300 then raise exception 'Operação inválida'; end if;
 if operation='suspend' then
  insert into control_private.account_blocks(user_id,actor_id,reason) values(target,(select auth.uid()),trim(reason))
  on conflict(user_id) do update set actor_id=excluded.actor_id,reason=excluded.reason,blocked_at=now();
 elsif operation='reactivate' then
  delete from control_private.account_blocks where user_id=target;
 end if;
 if operation<>'reactivate' then
  insert into control_private.revoked_account_sessions(session_id,user_id) select ss.id,ss.user_id from auth.sessions ss where ss.user_id=target on conflict(session_id) do nothing;
  delete from auth.sessions where user_id=target;
 end if;
 perform public.control_account_log(target,operation,reason,'completed');
end $$;
create or replace function public.control_account_history(search_text text default '',page_number integer default 1) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 if page_number not between 1 and 100000 or length(coalesce(search_text,''))>254 then raise exception 'Filtro inválido'; end if;
 with events as (
 select a.id,a.actor_id,a.target_id,a.action,a.reason,a.outcome,a.occurred_at,'conta'::text area from control_private.account_operations a
 union all select e.id,e.actor_id,e.store_id,e.action,e.reason,'completed',e.occurred_at,'loja' from public.admin_events e
 ), filtered as (select e.*,u.email::text actor_email from events e left join auth.users u on u.id=e.actor_id where coalesce(search_text,'')='' or strpos(lower(concat_ws(' ',e.action,e.reason,e.target_id::text,u.email)),lower(trim(search_text)))>0),
 paged as (select * from filtered order by occurred_at desc,id desc limit 30 offset (page_number-1)*30)
 select jsonb_build_object('total',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(to_jsonb(paged)) from paged),'[]'::jsonb)) into result;
 return result;
end $$;
create or replace function public.control_edit_store(shop uuid,display_name text,reason text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 if coalesce(length(trim(display_name)),0) not between 2 and 120 or coalesce(length(trim(reason)),0) not between 5 and 300 then raise exception 'Dados inválidos'; end if;
 update public.stores set draft=jsonb_set(coalesce(draft,'{}'::jsonb),'{name}',to_jsonb(trim(display_name)),true),published=case when published is null then null else jsonb_set(published,'{name}',to_jsonb(trim(display_name)),true) end where id=shop;
 if not found then raise exception 'Loja não encontrada'; end if;
 perform public.control_account_log(shop,'edit_store',reason,'completed');
end $$;
create or replace function public.katalu_control_p0_marker() returns text language sql immutable set search_path='' as $$select 'control-p0-20261203'::text$$;
revoke all on function public.control_accounts(text,text,integer),public.control_assert_account(uuid,boolean),public.control_account_log(uuid,text,text,text),public.control_account_security(uuid,text,text),public.control_account_history(text,integer),public.control_edit_store(uuid,text,text) from public,anon;
grant execute on function public.control_accounts(text,text,integer),public.control_assert_account(uuid,boolean),public.control_account_log(uuid,text,text,text),public.control_account_security(uuid,text,text),public.control_account_history(text,integer),public.control_edit_store(uuid,text,text) to authenticated;
grant execute on function public.katalu_control_p0_marker() to anon,authenticated;
