-- P0 follow-up. Free access is distinct from settlement; never changes billing charges or provider contracts.
create table control_private.store_courtesies(
 store_id uuid primary key references public.stores(id) on delete cascade,
 terms_id uuid not null references public.personalized_contract_terms(id),
 granted_by uuid not null,
 valid_until date not null, reason text not null check(length(reason) between 5 and 300),
 granted_at timestamptz not null default now(), revoked_at timestamptz
);
alter table control_private.store_courtesies enable row level security;
revoke all on control_private.store_courtesies from public,anon,authenticated,service_role;
create function control_private.courtesy_active(shop uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from control_private.store_courtesies g
 join public.stores s on s.id=g.store_id and s.suspended_at is null
 join auth.users u on u.id=s.owner_id
 join public.personalized_contract_terms t on t.id=g.terms_id and t.store_id=s.id and t.kind='plan' and t.sales_mode=s.sales_mode
 where g.store_id=shop and g.revoked_at is null and g.valid_until >= (now() at time zone 'America/Sao_Paulo')::date
 and not exists(select 1 from control_private.account_blocks b where b.user_id=s.owner_id)
 and not coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
$$;
revoke all on function control_private.courtesy_active(uuid) from public,anon,authenticated,service_role;
create or replace function public.store_access_allowed(shop uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.stores st join control_private.account_blocks ab on ab.user_id=st.owner_id where st.id=shop)
 and (control_private.courtesy_active(shop) or public.personalized_trial_access(shop) or exists(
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
create or replace function personalized_private.current_limits(shop uuid)
returns table(product_limit integer, photo_limit integer)
language plpgsql volatile security definer set search_path='' as $$
begin
  if control_private.courtesy_active(shop) then
    return query select t.max_products,t.max_photos_per_product from control_private.store_courtesies g join public.personalized_contract_terms t on t.id=g.terms_id where g.store_id=shop;
    if found then return; end if;
  end if;
  if public.personalized_trial_access(shop) then
    return query select t.max_products,t.max_photos_per_product from public.personalized_trials tr
      join public.personalized_contract_terms t on t.id=tr.terms_id where tr.store_id=shop;
    if found then return; end if;
  end if;
  return query
    select t.max_products,t.max_photos_per_product
    from public.subscriptions s
    join public.personalized_contract_state st on st.contract_id=s.id and st.store_id=s.store_id
    join public.personalized_contract_terms t on t.id=st.active_terms_id and t.contract_id=s.id and t.store_id=s.store_id
    join public.stores store on store.id=s.store_id and store.suspended_at is null
    join public.platform_billing_environment cfg on cfg.singleton=true and cfg.environment=s.provider_environment
    where s.store_id=shop and s.kind='plan' and s.status in ('active','late')
      and s.provider_id is not null and s.paid_until is not null
      and (s.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
           or (s.status='late' and not s.cancel_at_period_end
             and s.paid_until+5 >= (now() at time zone 'America/Sao_Paulo')::date));
  if not found then raise exception 'Plano personalizado sem cobertura vigente' using errcode='P0001'; end if;
end $$;

revoke all on function personalized_private.current_limits(uuid) from public,anon,authenticated,service_role;
create function public.control_store_courtesy(shop uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 select jsonb_build_object('eligible',t.id is not null and s.suspended_at is null,
 'products',t.max_products,'photos',t.max_photos_per_product,'monthly_cents',t.monthly_cents,'mode',t.sales_mode,
 'valid_until',g.valid_until,'active',control_private.courtesy_active(s.id),'reason',g.reason,
 'paid_until',b.paid_until) into result
 from public.stores s left join public.subscriptions b on b.store_id=s.id and b.kind='plan'
 left join public.personalized_contract_state st on st.contract_id=b.id and st.store_id=s.id
 left join public.personalized_contract_terms t on t.id=st.active_terms_id and t.store_id=s.id and t.sales_mode=s.sales_mode
 left join control_private.store_courtesies g on g.store_id=s.id where s.id=shop;
 return result;
end $$;
create function public.control_set_store_courtesy(shop uuid,until_on date,reason text) returns void language plpgsql security definer set search_path='' as $$
declare chosen uuid; today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 if coalesce(length(trim(reason)),0) not between 5 and 300 then raise exception 'Motivo inválido'; end if;
 perform personalized_private.lock_shop(shop);
 if until_on is null then
  update control_private.store_courtesies g set revoked_at=now() where g.store_id=shop and g.revoked_at is null;
  if not found then raise exception 'Cortesia não localizada';end if;
  insert into control_private.account_operations(actor_id,target_id,action,reason,outcome) values(auth.uid(),shop,'revoke_courtesy',trim(reason),'completed');
  return;
 end if;
 if until_on<today or until_on>today+90 then raise exception 'Prazo inválido';end if;
 select t.id into chosen from public.stores s join public.subscriptions b on b.store_id=s.id and b.kind='plan'
 join public.personalized_contract_state st on st.contract_id=b.id and st.store_id=s.id
 join public.personalized_contract_terms t on t.id=st.active_terms_id and t.store_id=s.id and t.sales_mode=s.sales_mode
 join public.platform_billing_environment cfg on cfg.singleton and cfg.environment=b.provider_environment
 join auth.users u on u.id=s.owner_id
 where s.id=shop and s.suspended_at is null and not exists(select 1 from control_private.account_blocks ab where ab.user_id=s.owner_id)
 and not coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false);
 if not found then raise exception 'Loja sem termos ativos compatíveis';end if;
 insert into control_private.store_courtesies(store_id,terms_id,granted_by,valid_until,reason)
 values(shop,chosen,auth.uid(),until_on,trim(reason)) on conflict(store_id) do update
 set terms_id=excluded.terms_id,granted_by=excluded.granted_by,valid_until=excluded.valid_until,reason=excluded.reason,granted_at=now(),revoked_at=null;
 insert into control_private.account_operations(actor_id,target_id,action,reason,outcome) values(auth.uid(),shop,'grant_courtesy',trim(reason),'completed');
end $$;

-- No merchant or anonymous role may call this operation, even with admin code.
create function public.control_change_admin(actor uuid,target uuid,grant_access boolean,reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 if actor is null or target is null or actor=target or grant_access is null or coalesce(length(trim(reason)),0) not between 5 and 300 then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(91260301);
 if not exists(select 1 from public.platform_admins a where a.user_id=actor) then raise insufficient_privilege;end if;
 perform 1 from auth.users u where u.id=target for update;
 if not found then raise exception 'Conta não encontrada';end if;
 if grant_access then
  if exists(select 1 from public.stores s where s.owner_id=target) or exists(select 1 from public.store_members m where m.user_id=target)
   or exists(select 1 from control_private.account_blocks b where b.user_id=target)
   or not exists(select 1 from auth.users u where u.id=target and (to_jsonb(u)->>'email_confirmed_at') is not null and not coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
   then raise exception 'Use conta administrativa exclusiva e confirmada';end if;
  insert into public.platform_admins(user_id) values(target) on conflict do nothing;
 else
  if (select count(*) from public.platform_admins)<=1 then raise exception 'Último administrador';end if;
  delete from public.platform_admins a where a.user_id=target;
 end if;
 insert into control_private.revoked_account_sessions(session_id,user_id) select ss.id,ss.user_id from auth.sessions ss where ss.user_id=target on conflict(session_id) do nothing;
 delete from auth.sessions where user_id=target;
 insert into control_private.account_operations(actor_id,target_id,action,reason,outcome)
 values(actor,target,case when grant_access then 'grant_admin' else 'revoke_admin' end,trim(reason),'completed');
end $$;

-- Check all FK dependencies including private schemas. Refuse instead of cascading commercial data.
create function control_private.deletion_dependencies(parent_table regclass,target uuid,ignore_tables text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare f record; n bigint; result jsonb:='[]'::jsonb;
begin
 for f in select c.conrelid child,ns.nspname schema_name,cl.relname table_name,a.attname column_name,
 c.confdeltype delete_type
 from pg_constraint c join pg_class cl on cl.oid=c.conrelid join pg_namespace ns on ns.oid=cl.relnamespace
 join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
 join pg_attribute ref on ref.attrelid=c.confrelid and ref.attnum=c.confkey[1]
 where c.contype='f' and c.confrelid=parent_table and cardinality(c.conkey)=1 and ref.attname='id'
 loop
  if (f.schema_name||'.'||f.table_name)=any(ignore_tables) then continue;end if;
  if parent_table='auth.users'::regclass and f.schema_name='auth' and f.delete_type in ('c','n') then continue;end if;
  execute format('select count(*) from %s where %I=$1',f.child,f.column_name) into n using target;
  if n>0 then result=result||jsonb_build_array(jsonb_build_object('relation',f.schema_name||'.'||f.table_name,'count',n));end if;
 end loop;
 return result;
end $$;
revoke all on function control_private.deletion_dependencies(regclass,uuid,text[]) from public,anon,authenticated,service_role;
create function public.control_delete_preview(target uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.stores%rowtype; blockers jsonb;
begin
 perform public.control_assert_account(target,false);
 select * into s from public.stores x where x.owner_id=target;
 blockers:=control_private.deletion_dependencies('auth.users'::regclass,target,array['public.stores','public.store_members','control_private.account_blocks','control_private.code_attempts']);
 if s.id is not null then
  blockers:=blockers||control_private.deletion_dependencies('public.stores'::regclass,s.id,array['public.store_members']);
  if s.published is not null then blockers:=blockers||jsonb_build_array(jsonb_build_object('relation','Loja publicada','count',1));end if;
  if coalesce(s.draft::text,'') like '%/api/media%' or coalesce(s.draft::text,'') like '%vitrina-media/%' then blockers:=blockers||jsonb_build_array(jsonb_build_object('relation','Mídia vinculada ao rascunho','count',1));end if;
 end if;
 return jsonb_build_object('allowed',jsonb_array_length(blockers)=0,'store_id',s.id,'slug',s.slug,'blockers',blockers);
end $$;
create function public.control_delete_empty_store(target uuid,shop uuid,reason text) returns void language plpgsql security definer set search_path='' as $$
declare preview jsonb;
begin
 perform public.control_assert_account(target,false);
 if coalesce(length(trim(reason)),0) not between 5 and 300 then raise exception 'Motivo inválido';end if;
 perform personalized_private.lock_shop(shop);
 perform 1 from auth.users u where u.id=target for update;
 perform 1 from public.stores s where s.id=shop and s.owner_id=target for update;
 if not found then raise exception 'Loja não encontrada';end if;
 preview:=public.control_delete_preview(target);
 if (preview->>'allowed')::boolean is not true or preview->>'store_id'<>shop::text then raise exception 'Vínculos protegidos';end if;
 delete from public.stores s where s.id=shop and s.owner_id=target;
 insert into control_private.account_operations(actor_id,target_id,action,reason,outcome) values(auth.uid(),shop,'delete_empty_store',trim(reason),'completed');
end $$;

-- Financial refund lock is permanent until reconciliation; never retry an uncertain POST.
create table control_private.refund_requests(
 payment_id text primary key,store_id uuid not null,actor_id uuid not null,amount_cents int not null check(amount_cents>0),
 reason text not null check(length(reason) between 5 and 300),state text not null check(state in ('requested','submitted','uncertain','confirmed')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
alter table control_private.refund_requests enable row level security;
revoke all on control_private.refund_requests from public,anon,authenticated,service_role;
create function public.control_refund_reserve(actor uuid,payment text,shop uuid,amount int,reason text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.platform_admins a where a.user_id=actor) or coalesce(length(trim(reason)),0) not between 5 and 300 or amount<=0 then raise insufficient_privilege;end if;
 if not exists(select 1 from public.billing_charges c join public.subscriptions b on b.id=c.entitlement_id and b.store_id=c.store_id
 join public.platform_billing_environment cfg on cfg.singleton and cfg.environment=b.provider_environment
 where c.provider_payment_id=payment and c.store_id=shop and c.status='paid' and c.amount_cents=amount) then raise exception 'Cobrança não elegível';end if;
 insert into control_private.refund_requests(payment_id,store_id,actor_id,amount_cents,reason,state) values(payment,shop,actor,amount,trim(reason),'requested') on conflict do nothing;
 if not found then return false;end if;
 insert into control_private.account_operations(actor_id,target_id,action,reason,outcome) values(actor,shop,'refund',trim(reason),'requested');
 return true;
end $$;
create function public.control_refund_update(actor uuid,payment text,new_state text) returns void language plpgsql security definer set search_path='' as $$
declare request control_private.refund_requests%rowtype;
begin
 if new_state not in ('submitted','uncertain','confirmed') or not exists(select 1 from public.platform_admins a where a.user_id=actor) then raise insufficient_privilege;end if;
 update control_private.refund_requests r set state=new_state,updated_at=now() where r.payment_id=payment and r.state<>'confirmed' returning * into request;
 if found then insert into control_private.account_operations(actor_id,target_id,action,reason,outcome)
 values(actor,request.store_id,'refund',request.reason,case when new_state='confirmed' then 'completed' when new_state='uncertain' then 'failed' else 'requested' end);end if;
end $$;
create function public.control_refund_state(payment text) returns text language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 return (select r.state from control_private.refund_requests r where r.payment_id=payment);
end $$;

revoke all on function public.control_store_courtesy(uuid),public.control_set_store_courtesy(uuid,date,text),public.control_delete_preview(uuid),public.control_delete_empty_store(uuid,uuid,text),public.control_refund_state(text) from public,anon;
grant execute on function public.control_store_courtesy(uuid),public.control_set_store_courtesy(uuid,date,text),public.control_delete_preview(uuid),public.control_delete_empty_store(uuid,uuid,text),public.control_refund_state(text) to authenticated;
revoke all on function public.control_change_admin(uuid,uuid,boolean,text),public.control_refund_reserve(uuid,text,uuid,int,text),public.control_refund_update(uuid,text,text) from public,anon,authenticated;
grant execute on function public.control_change_admin(uuid,uuid,boolean,text),public.control_refund_reserve(uuid,text,uuid,int,text),public.control_refund_update(uuid,text,text) to service_role;
create function public.katalu_control_p0_completion_marker() returns text language sql immutable set search_path='' as $$select 'control-p0-completion-20261203'::text$$;
grant execute on function public.katalu_control_p0_completion_marker() to anon,authenticated;
