-- CANDIDATO V3: extensão do ledger de recargas existente, sem segunda carteira.
-- Instalar após billing-durable.proposed.sql, somente ambiente descartável.
begin;
set local lock_timeout='5s';
alter table public.ai_topups add column billing_review_owned boolean not null default false;
alter table public.ai_wallets add column billing_hold_owned boolean not null default false;
alter table public.ai_topup_events add column source_job_id bigint references billing_private.jobs(id);
alter table public.ai_topup_events drop constraint ai_topup_events_event_check;
alter table public.ai_topup_events drop constraint ai_topup_events_topup_id_event_key;
alter table public.ai_topup_events add constraint ai_topup_event_kind_v3 check(
 (event in ('credit','review') and source_job_id is null) or
 (event='refund_debit' and source_job_id is not null and amount_cents>0));
create unique index ai_topup_initial_events_v3 on public.ai_topup_events(topup_id,event) where event in ('credit','review');
create unique index ai_topup_refund_source_v3 on public.ai_topup_events(source_job_id) where event='refund_debit';
create index ai_topup_refunds_v3 on public.ai_topup_events(topup_id) where event='refund_debit';

-- Freeze only a hold owned by this candidate. Never clear a pre-existing administrative/legacy hold.
create function billing_private.hold_ai_topup(p_topup uuid,p_payment text)
returns void language plpgsql security invoker set search_path='' as $$
declare t public.ai_topups%rowtype;
begin
 select * into strict t from public.ai_topups where id=p_topup for update;
 insert into public.ai_wallets(store_id) values(t.store_id) on conflict(store_id) do nothing;
 update public.ai_wallets set billing_hold_owned=case when blocked_at is null then true else billing_hold_owned end,
   blocked_at=coalesce(blocked_at,clock_timestamp()) where store_id=t.store_id;
 update public.ai_topups set provider_id=p_payment,state='review',
   billing_review_owned=case when state<>'review' then true else billing_review_owned end,updated_at=clock_timestamp() where id=t.id;
 insert into public.ai_topup_events(topup_id,event,amount_cents) values(t.id,'review',t.amount_cents) on conflict do nothing;
end $$;
revoke all on function billing_private.hold_ai_topup(uuid,text) from public,anon,authenticated,service_role;

create function billing_private.release_ai_topup_hold(p_topup uuid,p_state text)
returns void language plpgsql security invoker set search_path='' as $$
declare t public.ai_topups%rowtype;
begin
 if p_state not in ('pending','received','canceled') then raise exception 'AI_STATE'; end if;
 update public.ai_topups set state=p_state,billing_review_owned=false,updated_at=clock_timestamp()
 where id=p_topup and (state<>'review' or billing_review_owned) returning * into t;
 if not found then raise exception 'AI_LEGACY_REVIEW'; end if;
 update public.ai_wallets w set blocked_at=null,billing_hold_owned=false
 where w.store_id=t.store_id and w.billing_hold_owned
   and not exists(select 1 from public.ai_topups x where x.store_id=t.store_id and x.state='review');
end $$;
revoke all on function billing_private.release_ai_topup_hold(uuid,text) from public,anon,authenticated,service_role;

-- Called only within fenced payment transaction. Lock order: topup -> wallet.
-- Consume/reserve/refund routines continue to use the existing ai_wallets and ai_ledger.
create function billing_private.apply_ai_topup_observation(p_topup uuid,p_job bigint,p_payment text,p_status text,
 p_refunded integer,p_pending boolean,p_previous_status text,p_previous_result text)
returns text language plpgsql security invoker set search_path='' as $$
declare t public.ai_topups%rowtype; w public.ai_wallets%rowtype; debited bigint; delta bigint; result text;
begin
 select * into strict t from public.ai_topups where id=p_topup for update;
 if t.state='review' and not t.billing_review_owned then return 'review'; end if;
 if p_status not in ('PENDING','OVERDUE','CONFIRMED','RECEIVED','AWAITING_RISK_ANALYSIS','DELETED','REFUNDED',
  'REFUND_REQUESTED','REFUND_IN_PROGRESS','PARTIALLY_REFUNDED','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')
 then
   perform billing_private.hold_ai_topup(t.id,p_payment);return 'review';
 end if;
 select coalesce(sum(amount_cents),0) into debited from public.ai_topup_events where topup_id=t.id and event='refund_debit';
 if coalesce(p_refunded,0)<debited or (p_status='REFUNDED' and p_refunded is distinct from t.amount_cents)
    or (p_status='PARTIALLY_REFUNDED' and (p_refunded is null or p_refunded<=0 or p_refunded>=t.amount_cents))
 then perform billing_private.hold_ai_topup(t.id,p_payment);return 'review'; end if;

 -- All completed refunds are cumulative. Debit only money already credited, never invent a negative wallet.
 if t.credited_at is not null and coalesce(p_refunded,0)>debited then
   delta:=p_refunded-debited;
   select * into strict w from public.ai_wallets where store_id=t.store_id for update;
   if w.balance_cents<delta then perform billing_private.hold_ai_topup(t.id,p_payment);return 'observed'; end if;
   update public.ai_wallets set balance_cents=balance_cents-delta where store_id=t.store_id;
   insert into public.ai_topup_events(topup_id,event,amount_cents,source_job_id) values(t.id,'refund_debit',delta::integer,p_job);
 end if;
 if p_pending or p_status in ('REFUND_REQUESTED','REFUND_IN_PROGRESS','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')
    or (p_status='DELETED' and t.credited_at is not null)
 then perform billing_private.hold_ai_topup(t.id,p_payment);return 'observed'; end if;

 if coalesce(p_refunded,0)>0 then
   -- No initial credit for a partially returned, never-credited payment without explicit pricing policy.
   if t.credited_at is null and p_refunded<t.amount_cents then
      perform billing_private.hold_ai_topup(t.id,p_payment);return 'review';
   end if;
   perform 1 from public.ai_wallets where store_id=t.store_id for update;
   update public.ai_topups set provider_id=p_payment where id=t.id;
   perform billing_private.release_ai_topup_hold(t.id,case when p_refunded=t.amount_cents then 'canceled' else 'received' end);
   return 'applied';
 end if;

 if t.state='review' then
   -- A held topup is not released on the first positive GET after dispute.
   if p_status<>'RECEIVED' or p_previous_status is distinct from 'RECEIVED' or p_previous_result is distinct from 'observed'
     then return 'observed'; end if;
   perform 1 from public.ai_wallets where store_id=t.store_id for update;
   perform billing_private.release_ai_topup_hold(t.id,case when t.credited_at is null then 'pending' else 'received' end);
 end if;
 -- The original function remains the single credit authority. credited_at prevents a second credit.
 result:=billing_private.ai_observe_topup(t.id,p_payment,t.customer_ref,t.amount_cents,t.provider_environment,p_status);
 if result='review' then return 'review'; end if;
 if (p_status='RECEIVED' and result='received') or
    (p_status='DELETED' and result='canceled') or
    (p_status in ('PENDING','OVERDUE','CONFIRMED','AWAITING_RISK_ANALYSIS') and result in ('pending','received')) then return 'applied'; end if;
 return 'review';
end $$;
revoke all on function billing_private.apply_ai_topup_observation(uuid,bigint,text,text,integer,boolean,text,text)
 from public,anon,authenticated,service_role;
commit;
