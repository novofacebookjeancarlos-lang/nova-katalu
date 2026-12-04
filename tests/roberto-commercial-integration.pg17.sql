-- Execute ONLY in Eva's disposable PG17, after pg-finance-effects-04.sql.
-- Reuse actual fenced fixture observations; never insert fabricated financial proof.
\set ON_ERROR_STOP on
begin;
do $$
declare n integer; last_disposition text;
begin
 if (select environment from public.platform_billing_environment where singleton)<>'sandbox' then
   raise exception 'disposable sandbox fixture required';
 end if;
 -- Inspect physical definition too; a generated column or unvalidated FK is a release failure.
 if not exists(select 1 from pg_attribute a where a.attrelid='commercial_private.financial_observations'::regclass
   and a.attname='source_job_id' and a.attnotnull and a.attgenerated='' and a.attidentity='' and a.atttypid='bigint'::regtype)
 then raise exception 'source_job_id must be explicit and required';end if;
 if public.billing_commercial_release_marker() is distinct from 'roberto-adao-atomic-v3' then
   raise exception 'integrated financial schema incomplete';
 end if;
 select count(*) into n from commercial_private.contract_bindings b
 join public.subscriptions s on s.id=b.contract_id
 where s.provider_id='sub_eva_finance' and b.environment='sandbox'
   and b.account_id='91000000-0000-4000-8000-000000000001'::uuid;
 if n<>1 then raise exception 'verified historical binding missing';end if;
 select count(*) into n from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' and f.provider_revision=o.observation_sequence;
 if n<6 then raise exception 'verified projection provenance incomplete: %',n;end if;
 if exists(select 1 from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' and f.provider_revision<>o.observation_sequence)
 then raise exception 'job identity used as revision';end if;
 select f.disposition into last_disposition from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' order by o.observation_sequence desc limit 1;
 if last_disposition is distinct from 'revoke' then raise exception 'full refund must revoke coverage';end if;
 if exists(select 1 from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' and o.result in ('observed','review') and f.disposition='retain')
 then raise exception 'unresolved observation retained rights';end if;
 if exists(select 1 from commercial_private.financial_observations f
 join billing_private.observations o on o.job_id=f.source_job_id
 where o.payment_id='pay_eva_race' and (f.refunded_cents<>coalesce(o.refund_done_cents,0) or f.gross_cents<>o.amount_cents
   or f.observed_at<>o.observed_at)) then raise exception 'projection does not match exact source fact';end if;
 if has_table_privilege('service_role','commercial_private.financial_observations','INSERT')
 then raise exception 'parallel projection writer enabled';end if;
 if to_regprocedure('commercial_private.project_verified_charge(bigint,date,date)') is not null
 then raise exception 'obsolete projection writer remains';end if;
end $$;
-- Exercise the actual accepted-quote path with synthetic provider identity.
-- A database test never creates a real Asaas subscription, charge or refund.
insert into auth.users(id,email,email_confirmed_at)
 values('96000000-0000-4000-8000-000000000001','roberto-gateway@example.invalid',now());
insert into public.stores(id,owner_id,slug,onboarding_step)
 values('96000000-0000-4000-8000-000000000002','96000000-0000-4000-8000-000000000001','roberto-gateway-fixture',6);
insert into commercial_private.offers(id,service_code,price_version,label,cycle,unit_cents,min_quantity,max_quantity,limits,sellable,feature_enabled)
 values
 ('96000000-0000-4000-8000-000000000003','plan','roberto-fixture-v1','Fixture plan','MONTHLY',1490,1,1,'{}',true,true),
 ('96000000-0000-4000-8000-000000000004','domain','roberto-fixture-v1','Fixture domain','MONTHLY',499,1,1,'{"domains":1}',true,true),
 ('96000000-0000-4000-8000-000000000005','ai.topup','roberto-fixture-v1','Fixture AI','ONE_TIME',990,1,1,'{}',true,true);
update public.addon_catalog set monthly_cents=499,feature_enabled=true,public_sale_enabled=true where kind='domain';
insert into commercial_private.offer_availability(service_code,current_offer_id,sales_enabled,feature_enabled)
 values ('plan','96000000-0000-4000-8000-000000000003',true,true),
 ('domain','96000000-0000-4000-8000-000000000004',true,true),
 ('ai.topup','96000000-0000-4000-8000-000000000005',true,true);
update public.ai_config set enabled=true,paid_enabled=true,topups_enabled=true,pilot_only=false,minimum_topup_cents=990,
 metered_enabled=true where singleton;
update billing_private.cancel_policy set enabled=true where environment='sandbox';

-- Reuse the existing consumer; the helper produces only a sanitized synthetic GET response.
create function pg_temp.roberto_fixture_observe(p_payment text,p_subscription text,p_ref text,p_due date,p_status text,
 p_amount integer,p_refund integer default null) returns text language plpgsql as $$
declare a constant uuid:='91000000-0000-4000-8000-000000000001'; j jsonb; snapshot jsonb;
begin
 perform public.billing_enqueue_asaas('sandbox',a,'fixture-quote-'||gen_random_uuid()::text,'PAYMENT_RECEIVED',p_payment);
 j:=public.billing_claim_job('sandbox',a,'payment');
 if j is null or j->>'paymentId' is distinct from p_payment then raise exception 'unexpected fixture job %',j;end if;
 snapshot:=jsonb_build_object('paymentId',p_payment,'subscription',p_subscription,'externalReference',p_ref,
   'customer','cus_roberto_quote','currency','BRL','method','PIX','amountCents',p_amount,'originalAmountCents',p_amount,
   'dueDate',p_due,'observedAt',clock_timestamp(),'status',p_status,'refundDoneCents',p_refund,
   'refundItems',case when p_refund is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('status','DONE','cents',p_refund)) end);
 return public.billing_apply_fenced_payment('sandbox',a,(j->>'id')::bigint,(j->>'leaseId')::uuid,snapshot);
end $$;

do $$
declare a constant uuid:='91000000-0000-4000-8000-000000000001';
 actor constant uuid:='96000000-0000-4000-8000-000000000001';
 shop constant uuid:='96000000-0000-4000-8000-000000000002';
 plan_op constant uuid:='96000000-0000-4000-8000-000000000011';
 addon_op constant uuid:='96000000-0000-4000-8000-000000000012';
 topup_op constant uuid:='96000000-0000-4000-8000-000000000013';
 today date:=(clock_timestamp() at time zone 'America/Sao_Paulo')::date;
 q uuid; plan uuid; addon uuid; topup uuid; lease uuid; old_lease uuid; next_due date; target jsonb; invoices jsonb; r text;
begin
 q:=(public.commercial_create_quote(shop,actor,'sandbox',a::text,'96000000-0000-4000-8000-000000000003',1,today+1)->>'quoteId')::uuid;
 if (public.commercial_accept_quote(shop,actor,'sandbox',a::text,q,plan_op,'roberto-fixture-v1',1490,clock_timestamp())->>'operationId')::uuid<>plan_op
 then raise exception 'plan acceptance failed';end if;
 if (public.commercial_accept_quote(shop,actor,'sandbox',a::text,q,gen_random_uuid(),'roberto-fixture-v1',1490,clock_timestamp())->>'operationId')::uuid<>plan_op
 then raise exception 'quote duplicate allocated another operation';end if;
 target:=public.billing_quote_target(shop,actor,'sandbox',a,plan_op,false);
 if target->'contract'<>'null'::jsonb then raise exception 'read-only recovery allocated';end if;
 target:=public.billing_quote_target(shop,actor,'sandbox',a,plan_op,true);
 plan:=(target->'contract'->>'id')::uuid;
 if plan is null or (target->>'amountCents')::integer<>1490 then raise exception 'plan reservation invalid';end if;
 if (public.billing_quote_target(shop,actor,'sandbox',a,plan_op,true)->'contract'->>'id')::uuid<>plan
 then raise exception 'quote retry changed contract';end if;
 if exists(select 1 from commercial_private.coverage where contract_id=plan) then raise exception 'reservation granted coverage';end if;
 -- Simulate the verified remote binding only, not a payment or coverage row.
 update public.subscriptions set provider_id='sub_roberto_quote_plan',customer_ref='cus_roberto_quote' where id=plan;
 r:=pg_temp.roberto_fixture_observe('pay_roberto_quote_plan','sub_roberto_quote_plan',null,today,'PENDING',1490);
 if r<>'applied' or exists(select 1 from commercial_private.coverage where contract_id=plan)
   or public.commercial_verify_legacy_contract(shop,plan,'sandbox',a::text)
 then raise exception 'pending payment granted coverage or paid right';end if;
 r:=pg_temp.roberto_fixture_observe('pay_roberto_quote_plan','sub_roberto_quote_plan',null,today,'RECEIVED',1490);
 if r<>'applied' or (select state from commercial_private.operations where id=plan_op)<>'confirmed'
   or not exists(select 1 from commercial_private.coverage where contract_id=plan and start_on=today and end_exclusive=(today+interval '1 month')::date)
 then raise exception 'plan quote payment or coverage failed';end if;
 if not public.commercial_verify_legacy_contract(shop,plan,'sandbox',a::text)
    or public.commercial_verify_legacy_contract(shop,plan,'production',a::text)
    or public.commercial_verify_legacy_contract(shop,plan,'sandbox','91000000-0000-4000-8000-000000000099')
 then raise exception 'paid right or financial isolation invalid';end if;
 raise notice 'PASS quote acceptance, idempotent reservation, pending/paid plan, source-linked coverage and scoped paid right';

 q:=(public.commercial_create_quote(shop,actor,'sandbox',a::text,'96000000-0000-4000-8000-000000000004',1,today+1)->>'quoteId')::uuid;
 perform public.commercial_accept_quote(shop,actor,'sandbox',a::text,q,addon_op,'roberto-fixture-v1',499,clock_timestamp());
 target:=public.billing_quote_target(shop,actor,'sandbox',a,addon_op,true);
 addon:=(target->'contract'->>'id')::uuid;
 if addon is null or addon=plan then raise exception 'addon did not allocate independent contract';end if;
 update public.subscriptions set provider_id='sub_roberto_quote_addon' where id=addon;
 if pg_temp.roberto_fixture_observe('pay_roberto_quote_addon','sub_roberto_quote_addon',null,today,'RECEIVED',499)<>'applied'
 then raise exception 'addon first payment failed';end if;
 select end_exclusive into strict next_due from commercial_private.coverage where contract_id=addon;
 -- The effect and its readback must be separate SQL statements: a subquery in
 -- the same expression can use the snapshot taken before a VOLATILE write.
 r:=pg_temp.roberto_fixture_observe('pay_roberto_quote_renew','sub_roberto_quote_addon',null,next_due,'RECEIVED',499);
 if r is distinct from 'applied' then raise exception 'renewal observation returned %',r;end if;
 if (select count(*) from commercial_private.coverage where contract_id=addon)<>2
 then raise exception 'renewal coverage count: %',(select count(*) from commercial_private.coverage where contract_id=addon);end if;
 if not exists(select 1 from commercial_private.coverage where contract_id=addon
   and charge_id='pay_roberto_quote_renew' and start_on=next_due and end_exclusive>next_due)
 then raise exception 'renewal interval missing';end if;
 if (select state from commercial_private.operations where id=addon_op) is distinct from 'confirmed'
 then raise exception 'addon operation not confirmed: %',(select state from commercial_private.operations where id=addon_op);end if;
 if pg_temp.roberto_fixture_observe('pay_roberto_quote_addon','sub_roberto_quote_addon',null,today,'CHARGEBACK_DISPUTE',499)<>'observed'
 then raise exception 'dispute failed';end if;
 if not exists(select 1 from jsonb_array_elements(public.commercial_read_coverage(shop,'sandbox',a::text)) x
    where x->>'chargeId'='pay_roberto_quote_addon' and x->>'disposition'='review')
 then raise exception 'commercial read hid dispute';end if;
 r:=pg_temp.roberto_fixture_observe('pay_roberto_quote_addon','sub_roberto_quote_addon',null,today,'RECEIVED',499);
 if r is distinct from 'observed' then raise exception 'first dispute recovery read: %',r;end if;
 r:=pg_temp.roberto_fixture_observe('pay_roberto_quote_addon','sub_roberto_quote_addon',null,today,'RECEIVED',499);
 if r is distinct from 'applied' then raise exception 'second dispute recovery read: %',r;end if;
 if not exists(select 1 from jsonb_array_elements(public.commercial_read_coverage(shop,'sandbox',a::text)) x
    where x->>'chargeId'='pay_roberto_quote_addon' and x->>'disposition'='retain')
 then raise exception 'recovered right not retained';end if;
 raise notice 'PASS independent addon, recurring coverage and two-read dispute recovery';

 if not public.billing_request_cancellation_v3(shop,addon,'sandbox',a) then raise exception 'cancel request failed';end if;
 lease:=public.billing_claim_cancellation_v3(addon,'sandbox',a);
 if lease is null or public.billing_confirm_cancellation_v3(addon,'sandbox',a,lease,'sub_roberto_quote_addon')
   or public.billing_cancellation_ready_v3(addon,'sandbox',a,lease,'[]'::jsonb)
 then raise exception 'cancellation bypassed readiness';end if;
 perform pg_temp.roberto_fixture_observe('pay_roberto_quote_addon','sub_roberto_quote_addon',null,today,'RECEIVED',499);
 perform pg_temp.roberto_fixture_observe('pay_roberto_quote_renew','sub_roberto_quote_addon',null,next_due,'RECEIVED',499);
 invoices:=jsonb_build_array(jsonb_build_object('paymentId','pay_roberto_quote_addon','status','RECEIVED','amountCents',499,'dueDate',today,'refundDoneCents',null),
   jsonb_build_object('paymentId','pay_roberto_quote_renew','status','RECEIVED','amountCents',499,'dueDate',next_due,'refundDoneCents',null));
 if public.billing_cancellation_ready_v3(addon,'sandbox',a,lease,invoices||jsonb_build_array(invoices->0)) then raise exception 'duplicate invoice list accepted';end if;
 if not public.billing_cancellation_ready_v3(addon,'sandbox',a,lease,invoices) then raise exception 'cancellation readiness failed';end if;
 -- Simulate an uncertain DELETE, then a new lease and verified remote deleted=true.
 old_lease:=lease;
 update billing_private.cancel_execution set lease_until=clock_timestamp()-interval '1 second' where contract_id=addon;
 lease:=public.billing_claim_cancellation_v3(addon,'sandbox',a);
 if lease is null or lease=old_lease then raise exception 'cancel lease not recovered';end if;
 if public.billing_confirm_cancellation_v3(addon,'sandbox',a,old_lease,'sub_roberto_quote_addon',true) then raise exception 'expired cancel lease confirmed';end if;
 if public.billing_confirm_cancellation_v3(addon,'sandbox',a,lease,'sub_roberto_quote_addon',false) then raise exception 'new DELETE accepted old readiness';end if;
 if not public.billing_confirm_cancellation_v3(addon,'sandbox',a,lease,'sub_roberto_quote_addon',true) then raise exception 'verified DELETE recovery failed';end if;
 if not exists(select 1 from public.subscriptions where id=addon and cancellation_confirmed_at is not null and cancel_at_period_end and paid_until>=today)
   or exists(select 1 from public.subscriptions where id=plan and cancel_at_period_end)
 then raise exception 'cancellation affected paid coverage or base plan';end if;
 raise notice 'PASS fenced cancellation, complete invoice proof and independent paid coverage';

 q:=(public.commercial_create_quote(shop,actor,'sandbox',a::text,'96000000-0000-4000-8000-000000000005',1,today+1)->>'quoteId')::uuid;
 perform public.commercial_accept_quote(shop,actor,'sandbox',a::text,q,topup_op,'roberto-fixture-v1',990,clock_timestamp());
 target:=public.billing_quote_target(shop,actor,'sandbox',a,topup_op,true);
 topup:=(target->'topup'->>'id')::uuid;
 if topup is null or (public.billing_quote_target(shop,actor,'sandbox',a,topup_op,true)->'topup'->>'id')::uuid<>topup
 then raise exception 'topup quote idempotency failed';end if;
 r:=pg_temp.roberto_fixture_observe('pay_roberto_quote_topup',null,'katalu-ai-'||topup::text,today,'RECEIVED',990);
 if r is distinct from 'applied' then raise exception 'topup observation returned %',r;end if;
 if (select state from commercial_private.operations where id=topup_op) is distinct from 'confirmed'
 then raise exception 'topup quote operation not confirmed';end if;
 perform pg_temp.roberto_fixture_observe('pay_roberto_quote_topup',null,'katalu-ai-'||topup::text,today,'RECEIVED',990);
 if (select count(*) from public.ai_topup_events where topup_id=topup and event='credit')<>1
   or (select balance_cents from public.ai_wallets where store_id=shop)<>990 then raise exception 'duplicate credit';end if;
 perform pg_temp.roberto_fixture_observe('pay_roberto_quote_topup',null,'katalu-ai-'||topup::text,today,'PARTIALLY_REFUNDED',990,100);
 perform pg_temp.roberto_fixture_observe('pay_roberto_quote_topup',null,'katalu-ai-'||topup::text,today,'PARTIALLY_REFUNDED',990,100);
 if (select balance_cents from public.ai_wallets where store_id=shop)<>890 then raise exception 'partial refund duplicated';end if;
 perform pg_temp.roberto_fixture_observe('pay_roberto_quote_topup',null,'katalu-ai-'||topup::text,today,'REFUNDED',990,990);
 if (select balance_cents from public.ai_wallets where store_id=shop)<>0 then raise exception 'full refund balance invalid';end if;
 if pg_temp.roberto_fixture_observe('pay_roberto_quote_addon','sub_roberto_quote_addon',null,today,'REFUNDED',499,499)<>'applied'
 then raise exception 'addon full refund not applied';end if;
 -- A later contradictory snapshot cannot erase a completed refund. It remains review/revoke,
 -- and the commercial projection must still preserve the exact (zero) refund in that source.
 if pg_temp.roberto_fixture_observe('pay_roberto_quote_addon','sub_roberto_quote_addon',null,today,'RECEIVED',499)<>'review'
 then raise exception 'refund regression not quarantined';end if;
 if exists(select 1 from jsonb_array_elements(public.commercial_read_coverage(shop,'sandbox',a::text)) x
    where x->>'chargeId'='pay_roberto_quote_addon' and x->>'disposition'='retain')
 then raise exception 'refunded access resurrected';end if;
 if not exists(select 1 from jsonb_array_elements(public.billing_quote_evidence(shop,actor,'sandbox',a,topup_op)) x
    where x->>'providerPaymentId'='pay_roberto_quote_topup' and x->>'state'='refunded')
 then raise exception 'topup verified evidence missing';end if;
 raise notice 'PASS quote topup, one credit, partial/full refund and contradictory evidence blocked';

 -- A late invoice never creates coverage; payment after a gap creates only its own interval.
 next_due:=(today+interval '2 months')::date;
 r:=pg_temp.roberto_fixture_observe('pay_roberto_quote_gap','sub_roberto_quote_plan',null,next_due,'OVERDUE',1490);
 if r is distinct from 'applied' or exists(select 1 from commercial_private.coverage where charge_id='pay_roberto_quote_gap')
 then raise exception 'overdue unpaid invoice granted coverage';end if;
 r:=pg_temp.roberto_fixture_observe('pay_roberto_quote_gap','sub_roberto_quote_plan',null,next_due,'RECEIVED',1490);
 if r is distinct from 'applied' then raise exception 'delayed payment observation: %',r;end if;
 if (select count(*) from commercial_private.coverage where contract_id=plan)<>2
    or not exists(select 1 from commercial_private.coverage where contract_id=plan and charge_id='pay_roberto_quote_gap' and start_on=next_due and end_exclusive=(next_due+interval '1 month')::date)
    or exists(select 1 from commercial_private.coverage where contract_id=plan
       and start_on<=((today+interval '1 month')::date) and end_exclusive>((today+interval '1 month')::date))
 then raise exception 'discontinuous coverage was bridged or lost';end if;
 raise notice 'PASS overdue invoice and later payment with uncovered gap';
end $$;
rollback;
