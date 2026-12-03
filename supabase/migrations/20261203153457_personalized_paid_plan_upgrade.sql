-- Upgrade de plano pago na assinatura PIX existente. Sem nova cobrança, sem pró-rata.
begin;
set local lock_timeout='5s';
create table public.personalized_paid_upgrade_requests (
 id uuid primary key default gen_random_uuid(),store_id uuid not null,contract_id uuid not null,terms_id uuid not null unique,
 previous_cents int not null check(previous_cents>0),effective_on date not null,
 provider_id text not null,status text not null default 'reserved' check(status in ('reserved','synced','applied')),
 created_at timestamptz not null default now(),synced_at timestamptz,applied_at timestamptz,
 foreign key(terms_id,contract_id,store_id) references public.personalized_contract_terms(id,contract_id,store_id)
);
create unique index personalized_paid_upgrade_open on public.personalized_paid_upgrade_requests(contract_id) where status<>'applied';
alter table public.personalized_paid_upgrade_requests enable row level security;
revoke all on public.personalized_paid_upgrade_requests from public,anon,authenticated,service_role;
grant select on public.personalized_paid_upgrade_requests to service_role;
create function personalized_private.plan_terms_for_due(contract uuid,shop uuid,due date) returns uuid
language sql stable security definer set search_path='' as $$
 select t.id from public.personalized_contract_terms t
 where t.contract_id=contract and t.store_id=shop and t.kind='plan' and t.effective_from<=due
 order by t.effective_from desc,t.revision desc limit 1
$$;
revoke all on function personalized_private.plan_terms_for_due(uuid,uuid,date) from public,anon,authenticated,service_role;
create function personalized_private.expected_plan_amount(contract uuid,shop uuid,payment text,due date,fallback int) returns int
language plpgsql stable security definer set search_path='' as $$
declare n int; term uuid;
begin
 select c.amount_cents into n from public.billing_charges c where c.provider_payment_id=payment and c.entitlement_id=contract and c.store_id=shop;
 if found then return n; end if;
 term:=personalized_private.plan_terms_for_due(contract,shop,due);
 if term is not null then select t.monthly_cents into n from public.personalized_contract_terms t where t.id=term;return n; end if;
 select r.previous_cents into n from public.personalized_paid_upgrade_requests r where r.contract_id=contract and r.store_id=shop and r.effective_on>due order by r.effective_on limit 1;
 return coalesce(n,fallback);
end $$;
revoke all on function personalized_private.expected_plan_amount(uuid,uuid,text,date,int) from public,anon,authenticated,service_role;
create function public.reserve_paid_plan_upgrade(shop uuid,actor uuid,quote jsonb,provider text,first_due date,previous_cents int)
returns uuid language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; st public.personalized_contract_state%rowtype;
 current_terms public.personalized_contract_terms%rowtype; next_terms public.personalized_contract_terms%rowtype;
 request public.personalized_paid_upgrade_requests%rowtype; chosen uuid; current_mode text;
 today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 perform personalized_private.lock_shop(shop);
 select x.sales_mode into current_mode from public.stores x where x.id=shop and x.owner_id=actor and x.suspended_at is null;
 if not found or not public.store_access_allowed(shop) or jsonb_typeof(quote) is distinct from 'object' or quote->>'kind' is distinct from 'plan' then raise exception 'Plano indisponível';end if;
 select * into s from public.subscriptions x where x.store_id=shop and x.kind='plan' for update;
 if not found or s.status<>'active' or s.provider_id is distinct from provider or provider is null or
   s.provider_environment is distinct from (select environment from public.platform_billing_environment where singleton=true) or
   s.cancel_at_period_end or s.canceled_at is not null or s.monthly_cents is distinct from previous_cents
   then raise exception 'Contrato em conciliação';end if;
 select * into request from public.personalized_paid_upgrade_requests r where r.contract_id=s.id and r.status<>'applied';
 if found then
   select * into next_terms from public.personalized_contract_terms x where x.id=request.terms_id;
   if not (to_jsonb(next_terms) @> quote) or request.provider_id<>provider then raise exception 'Outro upgrade está pendente';end if;
   return request.id;
 end if;
 if first_due is null or first_due<>s.paid_until+1 or first_due<=today+1 or
   exists(select 1 from public.billing_charges c where c.entitlement_id=s.id and c.status in ('pending','late'))
   then raise exception 'Regularize cobranças antes de solicitar upgrade';end if;
 select * into st from public.personalized_contract_state x where x.contract_id=s.id;
 if found and st.pending_terms_id is not null then raise exception 'Contrato em conciliação';end if;
 if st.active_terms_id is not null then select * into current_terms from public.personalized_contract_terms x where x.id=st.active_terms_id;end if;
 if (quote->>'monthly_cents')::int<s.monthly_cents or (current_mode='storefront' and quote->>'sales_mode'<>'storefront')
   or (current_terms.id is not null and ((quote->>'max_products')::int<current_terms.max_products or
      (quote->>'max_photos_per_product')::int<current_terms.max_photos_per_product or
      ((quote->>'max_products')::int=current_terms.max_products and (quote->>'max_photos_per_product')::int=current_terms.max_photos_per_product and quote->>'sales_mode'=current_mode)))
   or (current_terms.id is null and (quote->>'monthly_cents')::int<=s.monthly_cents)
   then raise exception 'Somente upgrade é permitido';end if;
 if (select count(*) from public.products p where p.store_id=shop)>(quote->>'max_products')::int
   or exists(select 1 from public.products p where p.store_id=shop and personalized_private.photo_count(shop,p.id)>(quote->>'max_photos_per_product')::int)
   then raise exception 'Limites inferiores ao consumo';end if;
 insert into public.personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,
  max_products,max_photos_per_product,base_cents,product_cents,photo_cents,rounding_cents,monthly_cents)
 values(s.id,shop,'plan',coalesce(current_terms.revision,0)+1,quote->>'price_table_version',first_due,quote->>'sales_mode',
  (quote->>'max_products')::int,(quote->>'max_photos_per_product')::int,(quote->>'base_cents')::int,
  (quote->>'product_cents')::int,(quote->>'photo_cents')::int,(quote->>'rounding_cents')::int,(quote->>'monthly_cents')::int)
 returning * into next_terms;
 if not (to_jsonb(next_terms) @> quote) then raise exception 'Termos inválidos';end if;
 insert into public.personalized_contract_state(contract_id,store_id,pending_terms_id) values(s.id,shop,next_terms.id)
 on conflict(contract_id) do update set pending_terms_id=excluded.pending_terms_id,updated_at=now();
 insert into public.personalized_paid_upgrade_requests(store_id,contract_id,terms_id,previous_cents,effective_on,provider_id)
 values(shop,s.id,next_terms.id,s.monthly_cents,first_due,provider) returning id into chosen;
 return chosen;
end $$;
revoke all on function public.reserve_paid_plan_upgrade(uuid,uuid,jsonb,text,date,int) from public,anon,authenticated;
grant execute on function public.reserve_paid_plan_upgrade(uuid,uuid,jsonb,text,date,int) to service_role;
create function public.confirm_paid_plan_upgrade(shop uuid,request_id uuid,provider text,verified_cents int)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform personalized_private.lock_shop(shop);
 update public.personalized_paid_upgrade_requests r set status='synced',synced_at=now()
 where r.id=request_id and r.store_id=shop and r.provider_id=provider and r.status in ('reserved','synced')
 and exists(select 1 from public.personalized_contract_terms t where t.id=r.terms_id and t.monthly_cents=verified_cents);
 return found or exists(select 1 from public.personalized_paid_upgrade_requests r join public.personalized_contract_terms t on t.id=r.terms_id where r.id=request_id and r.store_id=shop and r.provider_id=provider and r.status='applied' and t.monthly_cents=verified_cents);
end $$;
revoke all on function public.confirm_paid_plan_upgrade(uuid,uuid,text,int) from public,anon,authenticated;
grant execute on function public.confirm_paid_plan_upgrade(uuid,uuid,text,int) to service_role;
create or replace function personalized_private.bind_plan_invoice() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.personalized_contract_terms%rowtype; existing public.billing_charges%rowtype; term uuid;
begin
 select * into existing from public.billing_charges c where c.provider_payment_id=new.provider_payment_id and c.entitlement_id=new.entitlement_id and c.store_id=new.store_id;
 if found then new.personalized_terms_id:=existing.personalized_terms_id;return new;end if;
 term:=personalized_private.plan_terms_for_due(new.entitlement_id,new.store_id,new.due_on);
 if term is null then return new;end if;
 select * into t from public.personalized_contract_terms x where x.id=term;
 if new.amount_cents<>t.monthly_cents then raise exception 'Fatura divergente do plano contratado';end if;
 new.personalized_terms_id:=t.id;return new;
end $$;
create or replace function personalized_private.protect_plan_mode() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.sales_mode is distinct from old.sales_mode and exists(
   select 1 from public.personalized_contract_state st join public.subscriptions s on s.id=st.contract_id where st.store_id=old.id and s.kind='plan')
 and not exists(select 1 from public.personalized_contract_state st join public.personalized_contract_terms t on t.id=st.active_terms_id where st.store_id=old.id and t.kind='plan' and t.sales_mode=new.sales_mode)
 then raise exception 'Alteração de modalidade exige upgrade autorizado';end if;
 return new;
end $$;
create or replace function personalized_private.activate_paid_plan() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.personalized_contract_terms%rowtype; r public.personalized_paid_upgrade_requests%rowtype;
begin
 if new.personalized_terms_id is null or new.status<>'paid' then return null;end if;
 select * into t from public.personalized_contract_terms x where x.id=new.personalized_terms_id and x.contract_id=new.entitlement_id and x.store_id=new.store_id;
 if not found or t.kind<>'plan' then return null;end if;
 update public.personalized_contract_state set active_terms_id=t.id,pending_terms_id=null,updated_at=now()
 where contract_id=new.entitlement_id and store_id=new.store_id and pending_terms_id=t.id;
 if not found then return null;end if;
 update public.personalized_paid_upgrade_requests set status='applied',synced_at=coalesce(synced_at,now()),applied_at=now() where terms_id=t.id and status<>'applied' returning * into r;
 if found then
  update public.subscriptions set monthly_cents=t.monthly_cents where id=t.contract_id and store_id=t.store_id;
  update public.stores set sales_mode=t.sales_mode where id=t.store_id;
 end if;
 return null;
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


create or replace function public.katalu_personalized_release_marker() returns text language sql stable set search_path='' as $$ select 'personalized-unified-v2'::text $$;
create function public.expected_personalized_pix_amount(contract uuid,shop uuid,payment text,due date)
returns int language plpgsql stable security definer set search_path='' as $$
declare fallback int;
begin
 select s.monthly_cents into fallback from public.subscriptions s where s.id=contract and s.store_id=shop and s.kind='plan';
 if not found then raise exception 'Assinatura inválida';end if;
 return personalized_private.expected_plan_amount(contract,shop,payment,due,fallback);
end $$;
revoke all on function public.expected_personalized_pix_amount(uuid,uuid,text,date) from public,anon,authenticated;
grant execute on function public.expected_personalized_pix_amount(uuid,uuid,text,date) to service_role;
commit;
