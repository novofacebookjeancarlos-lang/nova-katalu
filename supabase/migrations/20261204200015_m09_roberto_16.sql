-- Candidate, after Adão 07/11 reconciled and Roberto commercial projection.
-- Accepted quote is authority for commercial intent; existing subscriptions and ai_topups
-- remain the only economic resources. No production creation enabled by this candidate.
begin;
set local lock_timeout='5s';

-- Acceptance is INSERT-only. Confirmation belongs only to the fenced observation trigger.
-- Adão must not use the former service-role transition to confirm independently.
revoke update on commercial_private.operations from service_role;
revoke execute on function public.commercial_transition_operation(uuid,uuid,text,text,uuid,text,text,text) from service_role;
alter table commercial_private.operations add column topup_id uuid references public.ai_topups(id);
alter table commercial_private.operations add constraint commercial_operation_target_exclusive
 check(num_nonnulls(contract_id,topup_id)<=1);
create unique index commercial_operation_contract_once on commercial_private.operations(contract_id) where contract_id is not null;
create unique index commercial_operation_topup_once on commercial_private.operations(topup_id) where topup_id is not null;

-- Direct caller passes only identities, never a price, due date or provider resource ID.
-- p_allocate=false is read/recovery only. All allocation uses the existing reservation RPCs.
create function public.billing_quote_target(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid,p_allocate boolean)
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

 if op.contract_id is null and op.topup_id is null and p_allocate then
   if p_environment<>'sandbox' or op.state<>'reserved' then raise exception 'BILLING_QUOTE_CREATION_DISABLED';end if;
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
revoke all on function public.billing_quote_target(uuid,uuid,text,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.billing_quote_target(uuid,uuid,text,uuid,uuid,boolean) to service_role;

-- Evidence of contracting completion is the very same committed observation.
-- Subsequent disputes change rights via projection, not the immutable accepted quote.
create function billing_private.confirm_quote_observation() returns trigger
language plpgsql security invoker set search_path='' as $$
declare j billing_private.jobs%rowtype; op commercial_private.operations%rowtype;
begin
 if new.result<>'applied' or new.adjudication_code is not null or coalesce(new.refund_done_cents,0)<>0
  or new.provider_status not in ('CONFIRMED','RECEIVED')
  or exists(select 1 from jsonb_array_elements(new.refund_items) item where item->>'status'='PENDING')
 then return new;end if;
 select * into strict j from billing_private.jobs where id=new.job_id;
 select * into op from commercial_private.operations x where x.environment=j.environment and x.account_id=j.account_id::text
   and ((new.contract_id is not null and x.contract_id=new.contract_id) or (new.topup_id is not null and x.topup_id=new.topup_id))
   and x.state in ('pending','reconciling') for update;
 if not found then return new;end if;
 if not exists(select 1 from commercial_private.quotes q where q.id=op.quote_id and q.total_cents=new.amount_cents
     and (new.contract_id is null or exists(select 1 from public.subscriptions s where s.id=new.contract_id
       and s.store_id=op.store_id and s.first_due_on=new.due_on)))
 then return new;end if;
 if new.contract_id is not null then
   if not exists(select 1 from commercial_private.financial_observations f join commercial_private.coverage c on c.id=f.coverage_id
      where f.source_job_id=new.job_id and f.disposition='retain' and c.contract_id=op.contract_id and c.store_id=op.store_id)
   then return new;end if;
 elsif new.provider_status<>'RECEIVED' or not exists(select 1 from public.ai_topups t where t.id=op.topup_id
    and t.store_id=op.store_id and t.provider_id=new.payment_id and t.state='received' and t.credited_at is not null)
 then return new;end if;
 update commercial_private.operations set state='confirmed',updated_at=clock_timestamp() where id=op.id;
 insert into commercial_private.audit(store_id,operation_id,event_type,details)
  values(op.store_id,op.id,'operation_confirmed',jsonb_build_object('sourceJobId',new.job_id::text));
 return new;
end $$;
revoke all on function billing_private.confirm_quote_observation() from public,anon,authenticated,service_role;
-- PostgreSQL executes same-timing triggers in name order: project first, confirm afterwards.
create trigger roberto_z_confirm_quote_observation after insert on billing_private.observations
 for each row execute function billing_private.confirm_quote_observation();

create function public.billing_quote_evidence(p_store uuid,p_actor uuid,p_environment text,p_account uuid,p_operation uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'evidenceId','roberto-observation:'||f.job_id::text,'provider',jsonb_build_object('environment',j.environment,'accountId',j.account_id),
  'providerPaymentId',f.payment_id,'contractId',f.contract_id,'operationId',op.id,'externalReference',op.external_reference,
  'currency','BRL','grossCents',f.amount_cents,'refundedCents',coalesce(f.refund_done_cents,0),
  'state',case when f.adjudication_code is not null then 'pending'
    when f.provider_status in ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL') then 'disputed'
    when f.provider_status='REFUNDED' and f.refund_done_cents=f.amount_cents then 'refunded'
    when coalesce(f.refund_done_cents,0)>0 and f.refund_done_cents<f.amount_cents then 'partially_refunded'
    when f.result='applied' and f.provider_status in ('RECEIVED','CONFIRMED')
      and (f.contract_id is not null or f.provider_status='RECEIVED') and coalesce(f.refund_done_cents,0)=0
      and not exists(select 1 from jsonb_array_elements(f.refund_items) refund where refund->>'status'='PENDING')
      and (f.contract_id is null or exists(select 1 from commercial_private.financial_observations x
       where x.source_job_id=f.job_id and x.disposition='retain')) then 'confirmed'
    else 'pending' end,
  'verifiedAt',f.observed_at,'verifiedBy','asaas_adapter') order by f.observation_sequence),'[]'::jsonb)
 from commercial_private.operations op
 join public.stores st on st.id=op.store_id and st.owner_id=p_actor and st.suspended_at is null
 join billing_private.observations f on ((op.contract_id is not null and f.contract_id=op.contract_id)
    or (op.topup_id is not null and f.topup_id=op.topup_id))
 join billing_private.jobs j on j.id=f.job_id and j.environment=op.environment and j.account_id::text=op.account_id
 where op.id=p_operation and op.actor_id=p_actor and op.store_id=p_store and op.environment=p_environment
   and op.account_id=p_account::text and public.commercial_verify_account(p_environment,p_account::text)
   and not exists(select 1 from billing_private.observations newer join billing_private.jobs nj on nj.id=newer.job_id
      where newer.payment_id=f.payment_id and nj.environment=j.environment and nj.account_id=j.account_id
       and newer.observation_sequence>f.observation_sequence)
$$;
revoke all on function public.billing_quote_evidence(uuid,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.billing_quote_evidence(uuid,uuid,text,uuid,uuid) to service_role;
commit;
