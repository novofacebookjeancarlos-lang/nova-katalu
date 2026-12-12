-- F3 / DAD-01 / SEG-02 / SEG-07. Acesso em 30 dias + tolerância 3/7.
-- Sem alterar as assinaturas fixas existentes. A reserva não é ativação.
begin;
alter table public.personalized_trials add column billing_ready_at timestamptz;
-- Candidatos já vinculados e com pagamento confirmado preservam o acesso.
update public.personalized_trials tr set billing_ready_at=tr.started_at
where exists(select 1 from public.subscriptions s where s.id=tr.contract_id and s.provider_id is not null and s.paid_until is not null);
alter table public.personalized_contract_state add column support_locked_at timestamptz,
  add column support_lock_due_on date,
  add constraint personalized_support_lock_pair check((support_locked_at is null)=(support_lock_due_on is null));
create function personalized_private.billing_state(shop uuid) returns text
language sql stable security definer set search_path='' as $$
 select coalesce((
 select case
   when st.support_locked_at is not null then 'support_locked'
   when s.suspended_at is not null or exists(select 1 from control_private.account_blocks ab where ab.user_id=s.owner_id)
     or b.canceled_at is not null or b.status='canceled' or b.provider_environment<>cfg.environment then 'unavailable'
   when control_private.courtesy_active(shop) then 'courtesy'
   when tr.revoked_at is not null then 'unavailable'
   when tr.store_id is not null and tr.billing_ready_at is null then 'preparing'
   when b.provider_id is null then 'preparing'
   when tr.ends_at>now() then 'trial'
   when b.status='active' and b.paid_until>=clock.today and exists(select 1 from public.billing_charges c
       where c.entitlement_id=b.id and c.store_id=shop and c.status='paid'
       and (c.due_on+interval '1 month')::date-1>=clock.today) then 'current'
   when b.cancel_at_period_end then 'unavailable'
   when coalesce(b.paid_until+1,b.first_due_on) is null then 'unavailable'
   when clock.today>=coalesce(b.paid_until+1,b.first_due_on)+7 then 'support_locked'
   when clock.today>=coalesce(b.paid_until+1,b.first_due_on)+3 then 'grace_panel'
   when clock.today>=coalesce(b.paid_until+1,b.first_due_on) then 'grace_public'
   else 'unavailable' end
 from public.personalized_contract_state st
 join public.subscriptions b on b.id=st.contract_id and b.store_id=st.store_id and b.kind='plan'
 join public.stores s on s.id=st.store_id
 join public.platform_billing_environment cfg on cfg.singleton
 left join public.personalized_trials tr on tr.contract_id=b.id
 cross join lateral (select (now() at time zone 'America/Sao_Paulo')::date today) clock
 where st.store_id=shop), 'legacy')
$$;
revoke all on function personalized_private.billing_state(uuid) from public,anon,authenticated,service_role;
create function public.personalized_billing_status(shop uuid) returns text
language sql stable security definer set search_path='' as $$ select personalized_private.billing_state(shop) $$;
revoke all on function public.personalized_billing_status(uuid) from public,anon,authenticated;
grant execute on function public.personalized_billing_status(uuid) to service_role;

-- Só o servidor confirma a criação/recuperação da recorrência verificada no Asaas.
create function public.confirm_trial_billing(shop uuid,actor uuid,provider text,amount integer,due date)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform personalized_private.lock_shop(shop);
 update public.personalized_trials tr set billing_ready_at=coalesce(tr.billing_ready_at,now())
 from public.subscriptions b,public.stores s,public.personalized_contract_terms t,public.platform_billing_environment cfg
 where tr.store_id=shop and tr.actor_id=actor and s.id=shop and s.owner_id=actor and s.suspended_at is null
 and tr.revoked_at is null and b.id=tr.contract_id and b.store_id=shop and b.kind='plan'
 and b.provider_id=provider and b.customer_ref is not null and b.provider_environment=cfg.environment and cfg.singleton
 and b.first_due_on=due and tr.first_due_on=due and b.monthly_cents=amount and t.id=tr.terms_id and t.monthly_cents=amount
 and not exists(select 1 from control_private.account_blocks ab where ab.user_id=actor);
 return found;
end $$;
revoke all on function public.confirm_trial_billing(uuid,uuid,text,integer,date) from public,anon,authenticated;
grant execute on function public.confirm_trial_billing(uuid,uuid,text,integer,date) to service_role;

-- Bloqueio persistente no 7º dia. Uma baixa posterior não desfaz o bloqueio.
create function personalized_private.mark_support_lock(shop uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform personalized_private.lock_shop(shop);
 if personalized_private.billing_state(shop)<>'support_locked' then return false;end if;
 update public.personalized_contract_state st set support_locked_at=now(),support_lock_due_on=coalesce(b.paid_until+1,b.first_due_on)
 from public.subscriptions b where st.contract_id=b.id and st.store_id=shop and b.kind='plan'
 and st.support_locked_at is null and coalesce(b.paid_until+1,b.first_due_on) is not null;
 return found;
end $$;
revoke all on function personalized_private.mark_support_lock(uuid) from public,anon,authenticated,service_role;
create function public.expire_personalized_plans(batch_size int default 200) returns int
language plpgsql security definer set search_path='' as $$
declare shop uuid; total int:=0;
begin
 if batch_size is null or batch_size not between 1 and 1000 then raise exception 'Lote inválido';end if;
 for shop in select st.store_id from public.personalized_contract_state st join public.subscriptions b on b.id=st.contract_id
 where b.kind='plan' and st.support_locked_at is null and b.provider_id is not null
 and coalesce(b.paid_until+1,b.first_due_on)+7 <= (now() at time zone 'America/Sao_Paulo')::date
 and personalized_private.billing_state(st.store_id)='support_locked' order by st.store_id limit batch_size
 loop if personalized_private.mark_support_lock(shop) then total:=total+1;end if;end loop;
 return total;
end $$;
revoke all on function public.expire_personalized_plans(int) from public,anon,authenticated;
grant execute on function public.expire_personalized_plans(int) to service_role;
create function personalized_private.release_support_lock(target uuid) returns void
language plpgsql security definer set search_path='' as $$
declare shop uuid;
begin
 select s.id into shop from public.stores s where s.owner_id=target;
 if shop is null then return;end if;
 perform personalized_private.lock_shop(shop);
 if personalized_private.billing_state(shop)<>'support_locked' then return;end if;
 if not exists(select 1 from public.subscriptions b join public.platform_billing_environment cfg on cfg.singleton
   where b.store_id=shop and b.kind='plan' and b.status='active' and b.provider_environment=cfg.environment
   and b.provider_id is not null and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date
   and exists(select 1 from public.billing_charges c where c.entitlement_id=b.id and c.store_id=shop and c.status='paid'
     and (c.due_on+interval '1 month')::date-1 >= (now() at time zone 'America/Sao_Paulo')::date))
 then raise exception 'Regularize a mensalidade antes da reativação';end if;
 update public.personalized_contract_state st set support_locked_at=null,support_lock_due_on=null
 from public.subscriptions b where st.contract_id=b.id and st.store_id=shop and b.kind='plan';
end $$;
revoke all on function personalized_private.release_support_lock(uuid) from public,anon,authenticated,service_role;

create or replace function public.store_access_allowed(shop uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.stores st join control_private.account_blocks ab on ab.user_id=st.owner_id where st.id=shop)
 and (case when exists(select 1 from public.personalized_contract_state st join public.subscriptions b on b.id=st.contract_id where st.store_id=shop and b.kind='plan') then
    personalized_private.billing_state(shop) in ('trial','current','grace_public','courtesy')
    else exists(
    select 1 from public.stores s
    join public.subscriptions b on b.store_id=s.id and b.kind='plan'
    join public.platform_billing_environment cfg on cfg.singleton=true
    where s.id=shop and s.suspended_at is null
      and b.status='active' and b.provider_id is not null
      and b.provider_environment=cfg.environment
      and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
      and exists(select 1 from public.billing_charges c
        where c.entitlement_id=b.id and c.store_id=s.id and c.status='paid'
        and ((c.due_on + interval '1 month')::date - 1)>=(now() at time zone 'America/Sao_Paulo')::date)) end)
$$;


create or replace function public.merchant_paid_access(shop uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select public.owns_store(shop) and (case when personalized_private.billing_state(shop)='legacy' then public.store_access_allowed(shop)
 else personalized_private.billing_state(shop) in ('trial','current','grace_public','grace_panel','courtesy') end)
$$;
create or replace function public.control_account_allowed() returns boolean
language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null
 and not exists(select 1 from public.stores s where s.owner_id=(select auth.uid()) and personalized_private.billing_state(s.id)='support_locked')
 and not exists(select 1 from control_private.account_blocks b where b.user_id=(select auth.uid()))
 and not exists(select 1 from auth.users u where u.id=(select auth.uid()) and coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
 and not exists(select 1 from control_private.revoked_account_sessions r where r.user_id=(select auth.uid()) and r.session_id::text=(select auth.jwt()->>'session_id'))
$$;
revoke all on function public.control_account_allowed() from public,anon;
grant execute on function public.control_account_allowed() to authenticated,service_role;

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
 (ab.user_id is not null or personalized_private.billing_state(s.id)='support_locked' or coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false)) blocked,
 coalesce(ab.reason,case when personalized_private.billing_state(s.id)='support_locked' then 'Mensalidade vencida há 7 dias. Reativação manual após regularização.' end) block_reason,s.id store_id,s.slug,s.sales_mode,s.suspended_at,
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

create or replace function public.control_account_security(target uuid,operation text,reason text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform public.control_assert_account(target,false);
 if operation not in ('suspend','reactivate','revoke_sessions') or coalesce(length(trim(reason)),0) not between 5 and 300 then raise exception 'Operação inválida'; end if;
 if operation='suspend' then
  insert into control_private.account_blocks(user_id,actor_id,reason) values(target,(select auth.uid()),trim(reason))
  on conflict(user_id) do update set actor_id=excluded.actor_id,reason=excluded.reason,blocked_at=now();
 elsif operation='reactivate' then
  perform personalized_private.release_support_lock(target);
  delete from control_private.account_blocks where user_id=target;
 end if;
 if operation<>'reactivate' then
  insert into control_private.revoked_account_sessions(session_id,user_id) select ss.id,ss.user_id from auth.sessions ss where ss.user_id=target on conflict(session_id) do nothing;
  delete from auth.sessions where user_id=target;
 end if;
 perform public.control_account_log(target,operation,reason,'completed');
end $$;

-- O limite operacional segue o painel, não a disponibilidade pública.
create or replace function personalized_private.initialize_catalog_usage(shop uuid, allow_existing_excess boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare max_p integer; max_f integer; n integer; peak integer;
begin
  perform personalized_private.lock_shop(shop);
  select t.max_products,t.max_photos_per_product into max_p,max_f from public.personalized_contract_state st join public.personalized_contract_terms t on t.id=coalesce(st.active_terms_id,st.pending_terms_id) where st.store_id=shop and t.kind='plan';
  if not found then raise exception 'Plano personalizado sem termos'; end if;
  select count(*)::integer into n from public.products p where p.store_id=shop;
  select coalesce(max(personalized_private.photo_count(shop,p.id)),0) into peak from public.products p where p.store_id=shop;
  if not allow_existing_excess and (n>max_p or peak>max_f) then raise exception 'Consumo atual excede os limites do contrato'; end if;
  insert into public.personalized_usage_counters(store_id,product_count,initialized_at)
  values(shop,n,now()) on conflict(store_id) do update set product_count=excluded.product_count,initialized_at=now(),updated_at=now();
  insert into public.personalized_product_photo_usage(store_id,product_id,photo_count)
    select shop,p.id,personalized_private.photo_count(shop,p.id) from public.products p where p.store_id=shop
  on conflict(store_id,product_id) do update set photo_count=excluded.photo_count,updated_at=now();
  insert into personalized_private.enforced_stores(store_id) values(shop) on conflict do nothing;
end $$;
revoke all on function personalized_private.initialize_catalog_usage(uuid,boolean) from public,anon,authenticated,service_role;


create or replace function personalized_private.current_limits(shop uuid)
returns table(product_limit integer,photo_limit integer) language plpgsql volatile security definer set search_path='' as $$
begin
 if personalized_private.billing_state(shop)='courtesy' then
   return query select t.max_products,t.max_photos_per_product from control_private.store_courtesies g join public.personalized_contract_terms t on t.id=g.terms_id where g.store_id=shop;
   return;
 end if;
 if personalized_private.billing_state(shop) not in ('trial','current','grace_public','grace_panel') then
   raise exception 'Plano personalizado sem cobertura vigente' using errcode='P0001';end if;
 return query select t.max_products,t.max_photos_per_product from public.personalized_contract_state st
 join public.subscriptions b on b.id=st.contract_id and b.kind='plan'
 join public.personalized_contract_terms t on t.id=coalesce(st.active_terms_id,st.pending_terms_id)
 where st.store_id=shop;
 if not found then raise exception 'Plano personalizado sem cobertura vigente' using errcode='P0001';end if;
end $$;
create or replace function public.apply_billing_snapshot(
 event_key text, subscription_key text, payment_key text, amount integer,
 due date, outcome text, observation timestamptz
) returns boolean language plpgsql security definer set search_path=''
as $function$
declare shop uuid; entitlement uuid; coverage date; expected integer;
  contract_kind text; first_due date;
begin
 select s.store_id into shop from public.subscriptions s where s.provider_id=subscription_key;
 if shop is not null then perform personalized_private.lock_shop(shop); end if;
 select s.store_id,s.id,s.monthly_cents,s.kind,s.first_due_on
 into shop,entitlement,expected,contract_kind,first_due
 from public.subscriptions s where s.provider_id=subscription_key for update;
 if entitlement is not null and contract_kind='plan' then
   expected:=personalized_private.expected_plan_amount(entitlement,shop,payment_key,due,expected);
 end if;
 if entitlement is null or amount is distinct from expected
    or payment_key is null or event_key is null or due is null
    or observation is null or outcome is null
    or outcome not in ('pending','paid','late','reversed','canceled')
    or (contract_kind<>'plan' and due<first_due) then
   return false;
 end if;
 if exists(select 1 from public.billing_charges c
   where c.provider_payment_id=payment_key
   and (c.entitlement_id<>entitlement or c.store_id<>shop or c.amount_cents<>amount))
 then return false; end if;

 if contract_kind='plan' and outcome='paid' then perform personalized_private.mark_support_lock(shop); end if;

 insert into public.billing_events(event_id,provider_payment_id)
 values(event_key,payment_key) on conflict do nothing;
 if not found then
   return exists(select 1 from public.billing_events e
     join public.billing_charges c on c.provider_payment_id=e.provider_payment_id
     where e.event_id=event_key and e.provider_payment_id=payment_key
       and c.entitlement_id=entitlement);
 end if;

 insert into public.billing_charges as charge
   (provider_payment_id,store_id,amount_cents,due_on,status,observed_at,entitlement_id)
 values(payment_key,shop,amount,due,outcome,observation,entitlement)
 on conflict(provider_payment_id) do update
 set status=excluded.status, observed_at=excluded.observed_at
 where charge.entitlement_id=excluded.entitlement_id
   and charge.store_id=excluded.store_id
   and charge.amount_cents=excluded.amount_cents
   and charge.observed_at<=excluded.observed_at
   and (charge.status not in ('paid','reversed')
        or excluded.status='reversed'
        or (charge.status='paid' and excluded.status='paid'));

 -- Também cobre corrida entre dois contratos tentando usar o mesmo ID.
 -- Exceção reverte o evento em vez de marcar uma cobrança alheia como processada.
 if not exists(select 1 from public.billing_charges c
   where c.provider_payment_id=payment_key and c.entitlement_id=entitlement
     and c.store_id=shop and c.amount_cents=amount)
 then raise exception 'Cobrança pertence a outro contrato'; end if;


 if contract_kind<>'plan' then
   perform public.refresh_upgrade_coverage(entitlement);
   return true;
 end if;
 select max((c.due_on + interval '1 month')::date - 1)
 into coverage from public.billing_charges c
 where c.entitlement_id=entitlement and c.status='paid';
 update public.subscriptions set paid_until=coverage,status=case
  when canceled_at is not null then 'canceled'
  when coverage >= (now() at time zone 'America/Sao_Paulo')::date then 'active'
  when coverage is not null then 'suspended'
  when exists(select 1 from public.billing_charges c
              where c.entitlement_id=entitlement and c.status='late') then 'late'
  else 'pending' end
 where id=entitlement;
 return true;
end $function$;
revoke all on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz)
  to service_role;

create or replace function public.katalu_personalized_release_marker() returns text language sql stable set search_path='' as $$ select 'personalized-lifecycle-v3'::text $$;
create or replace function public.reserve_personalized_initial(
  shop uuid, actor uuid, quote jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; b public.subscriptions%rowtype;
  t public.personalized_contract_terms%rowtype; current_state public.personalized_contract_state%rowtype;
  env text:=(select environment from public.platform_billing_environment where singleton=true);
  requested_kind text:=quote->>'kind'; requested_price int:=(quote->>'monthly_cents')::int;
  requested_mode text:=quote->>'sales_mode';
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
  chosen uuid; has_contract boolean; has_state boolean;
begin
  if shop is null or actor is null or jsonb_typeof(quote) is distinct from 'object'
    or requested_kind is null or requested_kind<>'plan' or requested_price is null or requested_price<=0
    or requested_mode not in ('catalog','storefront') or env is null
    then raise exception 'Contratação personalizada indisponível'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(shop::text,52713));
  if requested_kind='video' and to_regclass('public.subscriptions_legacy_store_unique') is not null then
    raise exception 'Vídeos indisponíveis até o cutover comercial'; end if;
  if not exists(select 1 from public.stores x where x.id=shop and x.owner_id=actor
    and x.onboarding_step>=6 and x.suspended_at is null
    and not exists(select 1 from control_private.account_blocks ab where ab.user_id=actor)) then raise exception 'Loja ou modalidade indisponível'; end if;
  if exists(select 1 from public.legacy_lifetime_grants x where x.store_id=shop and x.revoked_at is null)
    and requested_kind='plan' then raise exception 'Plano vitalício não pode ser cobrado'; end if;
  select * into b from public.subscriptions x where x.store_id=shop and x.kind='plan' for update;
  if requested_kind='video' and (not found or b.provider_environment<>env or b.customer_ref is null or
    not (public.store_access_allowed(shop) or (b.status='pending' and exists(
      select 1 from public.personalized_contract_state z where z.contract_id=b.id and z.pending_terms_id is not null))))
    then raise exception 'Plano base não elegível para vídeo'; end if;
  select * into s from public.subscriptions x where x.store_id=shop and x.kind=requested_kind
    and (requested_kind='plan' or x.status<>'canceled') for update;
  has_contract:=found;
  if has_contract then
    select * into current_state from public.personalized_contract_state x where x.contract_id=s.id and x.store_id=shop;
    has_state:=found;
    if has_state then
      select * into t from public.personalized_contract_terms x where x.id=coalesce(current_state.pending_terms_id,current_state.active_terms_id);
      if not found or not (to_jsonb(t) @> quote) or s.provider_environment<>env
         or s.cancel_at_period_end or s.status='canceled' then raise exception 'Contrato já reservado ou preço mudou'; end if;
      return s.id;
    end if;
    if s.status<>'pending' or s.paid_until is not null or s.provider_id is not null or s.creating_since is not null or s.customer_ref is not null or s.customer_creating_since is not null
      or s.cancel_at_period_end or s.canceled_at is not null
      or (s.provider_environment<>env and (s.customer_ref is not null or s.customer_creating_since is not null))
      or exists(select 1 from public.billing_charges c where c.entitlement_id=s.id)
      then raise exception 'Contrato anterior preservado; solicite alteração assistida'; end if;
    chosen:=s.id;
    update public.subscriptions set monthly_cents=requested_price,provider_environment=env,
      first_due_on=today,billing_anchor_day=extract(day from today)::smallint,renewal_due_on=today
      where id=chosen;
  else
    insert into public.subscriptions(store_id,kind,monthly_cents,provider_environment,customer_ref,first_due_on,billing_anchor_day,renewal_due_on)
      values(shop,requested_kind,requested_price,env,case when requested_kind='video' then b.customer_ref end,
        today,extract(day from today)::smallint,today) returning id into chosen;
  end if;
  if requested_kind='plan' then
    if not exists(select 1 from public.stores x where x.id=shop and x.sales_mode=requested_mode) then
      update public.stores set sales_mode=requested_mode where id=shop and owner_id=actor and published is null and onboarding_step=6 and suspended_at is null;
      if not found then raise exception 'Modalidade indisponível';end if;
    end if;
    if (select count(*) from public.products x where x.store_id=shop)>(quote->>'max_products')::int
      then raise exception 'Uso de produtos acima da seleção'; end if;
    if exists(select 1 from public.products x where x.store_id=shop and
      (select count(distinct url) from (
        select unnest(x.photos) as url union all
        select v.photo from public.variants v where v.store_id=shop and v.product_id=x.id
      ) refs where nullif(trim(url),'') is not null)>(quote->>'max_photos_per_product')::int)
      then raise exception 'Uso de fotos acima da seleção'; end if;
  end if;
  insert into public.personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,
    max_products,max_photos_per_product,max_videos,max_views_per_cycle,base_cents,product_cents,photo_cents,rounding_cents,
    video_hosting_cents,video_views_cents,monthly_cents)
  values(chosen,shop,requested_kind,1,quote->>'price_table_version',today,requested_mode,
    (quote->>'max_products')::int,(quote->>'max_photos_per_product')::int,(quote->>'max_videos')::int,(quote->>'max_views_per_cycle')::int,
    coalesce((quote->>'base_cents')::int,0),coalesce((quote->>'product_cents')::int,0),coalesce((quote->>'photo_cents')::int,0),
    coalesce((quote->>'rounding_cents')::int,0),coalesce((quote->>'video_hosting_cents')::int,0),coalesce((quote->>'video_views_cents')::int,0),
    requested_price) returning * into t;
  -- Impede que uma chave não reconhecida seja ignorada silenciosamente.
  if not (to_jsonb(t) @> quote) then raise exception 'Termos inválidos'; end if;
  insert into public.personalized_contract_state(contract_id,store_id,pending_terms_id) values(chosen,shop,t.id);
  return chosen;
end $$;
revoke all on function public.reserve_personalized_initial(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_personalized_initial(uuid,uuid,jsonb) to service_role;


-- O lojista bloqueado por cobrança pode consultar a própria mensalidade, sem
-- reabrir o acesso aos dados operacionais nem permitir um usuário suspenso.
create function public.merchant_billing_locked() returns boolean
language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null
 and not exists(select 1 from control_private.account_blocks b where b.user_id=(select auth.uid()))
 and not exists(select 1 from auth.users u where u.id=(select auth.uid()) and coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
 and not exists(select 1 from control_private.revoked_account_sessions r where r.user_id=(select auth.uid()) and r.session_id::text=(select auth.jwt()->>'session_id'))
 and exists(select 1 from public.stores s where s.owner_id=(select auth.uid()) and personalized_private.billing_state(s.id)='support_locked')
$$;
revoke all on function public.merchant_billing_locked() from public,anon;
grant execute on function public.merchant_billing_locked() to authenticated;
-- Authenticated presentation of the same quotas enforced by database triggers.
create function public.merchant_plan_limits(shop uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p integer; f integer; used bigint;
begin
 if not public.merchant_paid_access(shop) then raise exception 'Acesso ao painel indisponível' using errcode='42501';end if;
 if exists(select 1 from personalized_private.enforced_stores where store_id=shop) then
   select product_limit,photo_limit into p,f from personalized_private.current_limits(shop);
   select product_count into used from public.personalized_usage_counters where store_id=shop;
   if used is null then raise exception 'Contador do plano indisponível';end if;
 else
   f:=100;
   select count(*) into used from public.products where store_id=shop;
 end if;
 return jsonb_build_object('maxProducts',p,'maxPhotos',f,'productCount',used);
end $$;
revoke all on function public.merchant_plan_limits(uuid) from public,anon;
grant execute on function public.merchant_plan_limits(uuid) to authenticated;
commit;
