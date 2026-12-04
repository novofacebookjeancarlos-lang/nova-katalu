-- Follow-up to M09: does not replay or amend any of the 19 installed migrations.
-- Activate production_sales_approved only after account, wallet and webhook are verified.
begin;
set local lock_timeout='5s';
alter table billing_private.accounts
  add column production_sales_approved boolean not null default false;
create or replace function public.billing_quote_target(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid,p_allocate boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare op commercial_private.operations%rowtype; q commercial_private.quotes%rowtype;
 s public.subscriptions%rowtype; t public.ai_topups%rowtype; base public.subscriptions%rowtype;
 reserved uuid; topup jsonb; today date:=(clock_timestamp() at time zone 'America/Sao_Paulo')::date;
begin
 if p_allocate is null or not public.commercial_verify_account(p_environment,p_account::text)
 then raise exception 'BILLING_QUOTE_SCOPE';end if;
 perform personalized_private.lock_shop(p_store);
 perform 1 from public.stores st join auth.users u on u.id=st.owner_id
  where st.id=p_store and st.owner_id=p_actor and st.suspended_at is null and st.onboarding_step>=6
  and u.email_confirmed_at is not null for update of st;
 if not found then raise exception 'BILLING_QUOTE_SCOPE';end if;
 select * into strict op from commercial_private.operations where id=p_operation and store_id=p_store
   and actor_id=p_actor and environment=p_environment and account_id=p_account::text for update;
 select * into strict q from commercial_private.quotes where id=op.quote_id and store_id=p_store
   and actor_id=p_actor and environment=p_environment and account_id=p_account::text;
 if op.external_reference<>'katalu-commercial-'||op.id::text or op.idempotency_key<>op.id
   or op.cycle<>q.cycle or op.service_code<>q.service_code or q.currency<>'BRL'
   or op.state='failed' then raise exception 'BILLING_QUOTE_MISMATCH';end if;

 if p_allocate and p_environment='production' and not exists(
    select 1 from billing_private.accounts a
    where a.environment=p_environment and a.account_id=p_account and a.production_sales_approved
    for share
 ) then raise exception 'BILLING_QUOTE_CREATION_DISABLED';end if;

 if op.contract_id is null and op.topup_id is null and p_allocate then
   if op.state<>'reserved' then raise exception 'BILLING_QUOTE_CREATION_DISABLED';end if;
   -- Accepted price is immutable. If an operational sale gate changed before first creation,
   -- do not create a different charge or silently substitute the current price.
   perform 1 from commercial_private.offer_availability a where a.service_code=q.service_code
      and a.current_offer_id=q.offer_id and a.sales_enabled and a.feature_enabled for share;
   if not found then raise exception 'BILLING_QUOTE_SALE_DISABLED';end if;
   if op.cycle='MONTHLY' and op.service_code='plan' then
     -- Personalized terms require Adão's existing terms adapter; never overwrite or drop limits.
     if q.limits<>'{}'::jsonb then raise exception 'BILLING_QUOTE_PLAN_TERMS_NOT_HOMOLOGATED';end if;
     perform public.ensure_plan_contract(p_store,q.total_cents);
     select * into strict s from public.subscriptions where store_id=p_store and kind='plan' for update;
     if s.provider_id is not null or s.creating_since is not null or s.customer_creating_since is not null
        or s.paid_until is not null or s.canceled_at is not null or s.status<>'pending'
        or s.monthly_cents<>q.total_cents
        or exists(select 1 from public.personalized_contract_state where contract_id=s.id)
     then raise exception 'BILLING_QUOTE_PLAN_RECONCILE';end if;
     -- Only an untouched plan may move environments; never retag financial history.
     if s.provider_environment<>p_environment and s.customer_ref is not null then raise exception 'BILLING_QUOTE_SCOPE';end if;
     update public.subscriptions set provider_environment=p_environment,first_due_on=coalesce(first_due_on,today)
       where id=s.id returning * into s;
     reserved:=s.id;
   elsif op.cycle='MONTHLY' and op.service_code in ('domain','bulk_ai','google_feed','erp_export') then
     select * into strict base from public.subscriptions where store_id=p_store and kind='plan' and provider_environment=p_environment for update;
     if not exists(select 1 from commercial_private.contract_bindings b where b.contract_id=base.id
       and b.store_id=p_store and b.environment=p_environment and b.account_id=p_account)
       or exists(select 1 from public.subscriptions x where x.store_id=p_store and x.kind=op.service_code
        and (x.status<>'canceled' or x.paid_until>=today))
     then raise exception 'BILLING_QUOTE_CONTRACT_EXISTS';end if;
     reserved:=public.reserve_upgrade_contract(p_store,op.service_code);
     select * into strict s from public.subscriptions where id=reserved and store_id=p_store for update;
     if s.kind<>op.service_code or s.monthly_cents<>q.total_cents or s.provider_environment<>p_environment
        or s.provider_id is not null or s.creating_since is not null then raise exception 'BILLING_QUOTE_MISMATCH';end if;
   elsif op.cycle='ONE_TIME' and op.service_code='ai.topup' then
     select * into strict base from public.subscriptions where store_id=p_store and kind='plan' and provider_environment=p_environment;
     if not exists(select 1 from commercial_private.contract_bindings b where b.contract_id=base.id
       and b.store_id=p_store and b.environment=p_environment and b.account_id=p_account)
       then raise exception 'BILLING_QUOTE_SCOPE';end if;
     perform 1 from public.ai_config where singleton for update;
     if exists(select 1 from public.ai_topups where store_id=p_store and state in ('creating','pending'))
       then raise exception 'BILLING_QUOTE_TOPUP_EXISTS';end if;
     topup:=public.ai_prepare_topup(p_store,p_actor,q.total_cents,p_environment);
     select * into strict t from public.ai_topups where id=(topup->>'id')::uuid and store_id=p_store for update;
     if t.amount_cents<>q.total_cents or t.provider_environment<>p_environment or t.state<>'creating'
       or t.provider_id is not null or t.attempted_at is not null then raise exception 'BILLING_QUOTE_MISMATCH';end if;
     op.topup_id:=t.id;
   else raise exception 'BILLING_QUOTE_SERVICE_NOT_HOMOLOGATED';
   end if;
   update commercial_private.operations set contract_id=reserved,topup_id=op.topup_id,
     state='pending',updated_at=clock_timestamp() where id=op.id returning * into op;
 end if;
 if op.contract_id is not null then
   select * into strict s from public.subscriptions where id=op.contract_id and store_id=p_store
     and provider_environment=p_environment and kind=op.service_code;
   if s.provider_id is null and s.monthly_cents<>q.total_cents then raise exception 'BILLING_QUOTE_MISMATCH';end if;
 elsif op.topup_id is not null then
   select * into strict t from public.ai_topups where id=op.topup_id and store_id=p_store and provider_environment=p_environment;
   if t.amount_cents<>q.total_cents then raise exception 'BILLING_QUOTE_MISMATCH';end if;
 end if;
 return jsonb_build_object('operationId',op.id,'quoteId',op.quote_id,'offerId',q.offer_id,
    'storeId',op.store_id,'actorId',op.actor_id,'environment',op.environment,'accountId',op.account_id,
    'externalReference',op.external_reference,'priceVersion',q.price_version,'serviceCode',op.service_code,
    'cycle',op.cycle,'amountCents',q.total_cents,'state',op.state,
    'contract',case when op.contract_id is null then null else to_jsonb(s) end,
    'topup',case when op.topup_id is null then null else to_jsonb(t) end);
end $$;
-- Keep the legacy safety checks and require the two M09 validated uniqueness indexes.
create or replace function public.katalu_upgrades_release_marker()
returns text language sql stable security definer set search_path='' as $$
 select case when to_regclass('public.addon_catalog') is not null
  and to_regclass('public.store_custom_domains') is not null
  and to_regclass('public.ai_bulk_batches') is not null
  and to_regclass('public.google_feed_settings') is not null
  and to_regclass('public.subscriptions_legacy_store_unique') is null
  and (select count(*) from pg_catalog.pg_index i
    where i.indrelid='public.subscriptions'::regclass
      and i.indexrelid in (to_regclass('public.subscriptions_one_base_plan'),
                            to_regclass('public.subscriptions_one_open_upgrade'))
      and i.indisunique and i.indisvalid and i.indisready and i.indislive)=2
  and not exists(select 1 from public.addon_catalog where public_sale_enabled)
  then 'upgrades-20261203131000' else 'incompatible' end
$$;
commit;
