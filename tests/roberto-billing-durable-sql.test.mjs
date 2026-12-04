import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {historicalMigrationFiles} from "./fixtures/historical-migrations.mjs";
import {PGlite} from "@electric-sql/pglite";

// Actual repository migrations, not surrogate economic functions. This is disposable PGlite,
// not the mandatory PostgreSQL 17 multi-session test. Eva's canonical replay is a separate gate.
test("v2 proposal over reconstructed schema: fencing, reversals, account isolation and wallet credit",async()=>{
 const db=new PGlite();
 try{
  const id=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
  const owner=id(1),shop=id(2),account=id(3),wallet=id(4),topup=id(5);
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true)) $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid(),auth.jwt() to authenticated;`);
  for(const file of await historicalMigrationFiles())
    await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
  for(const file of ["billing-durable.proposed.sql","billing-reconciliation.proposed.sql","billing-control.proposed.sql","billing-ai-adjustments.proposed.sql","billing-cancellation.proposed.sql"])
    await db.exec(await readFile("docs/fundacao/roberto/"+file,"utf8"));
  const v=async(q,p=[]) => (await db.query(q,p)).rows[0]?.v;
  await db.exec("update public.platform_billing_environment set environment='sandbox' where singleton");
  await db.query("insert into billing_private.accounts(environment,account_id,wallet_id) values('sandbox',$1,$2)",[account,wallet]);
  assert.equal(await v("select billing_durable_release_marker() v"),"roberto-billing-durable-v3");
  await db.query("insert into auth.users(id,email) values($1,'roberto-test@example.invalid')",[owner]);
  await db.query("insert into public.stores(id,owner_id,slug,onboarding_step) values($1,$2,'roberto-fixture',6)",[shop,owner]);
  await db.query("select ensure_plan_contract($1,500)",[shop]);
  await db.query("update public.subscriptions set provider_id='sub_roberto',customer_ref='cus_roberto',provider_environment='sandbox' where store_id=$1 and kind='plan'",[shop]);
  await db.query("insert into public.ai_topups(id,store_id,customer_ref,provider_environment,amount_cents) values($1,$2,'cus_roberto','sandbox',990)",[topup,shop]);
  const enqueue=(key,pay="pay_roberto",acc=account,env="sandbox")=>v("select billing_enqueue_asaas($1,$2,$3,'PAYMENT_RECEIVED',$4) v",[env,acc,key,pay]);
  const claim=(kind="payment")=>v("select billing_claim_job('sandbox',$1,$2) v",[account,kind]);
  const snap=(patch={})=>({paymentId:"pay_roberto",customer:"cus_roberto",subscription:"sub_roberto",externalReference:null,currency:"BRL",method:"PIX",amountCents:500,originalAmountCents:500,dueDate:new Date().toISOString().slice(0,10),observedAt:new Date().toISOString(),status:"RECEIVED",refundDoneCents:null,refundItems:[],...patch});
  const apply=(j,patch={})=>v("select billing_apply_fenced_payment('sandbox',$1,$2::bigint,$3::uuid,$4::jsonb) v",[account,j.id,j.leaseId,JSON.stringify(snap(patch))]);
  await db.exec("set role anon");
  await assert.rejects(enqueue("evt_denied"),/permission denied/);
  await db.exec("reset role;set role authenticated");
  await assert.rejects(claim(),/permission denied/);
  await assert.rejects(v("select billing_queue_health() v"),/permission denied|insufficient_privilege/);
  await db.exec("reset role;set role service_role");
  await assert.rejects(v("select apply_billing_snapshot('direct','sub_roberto','pay_roberto',500,current_date,'paid',now()) v"),/BILLING_FENCED_APPLY_REQUIRED/);
  await assert.rejects(v("select ai_observe_topup($1,'pay_topup','cus_roberto',990,'sandbox','RECEIVED') v",[topup]),/BILLING_FENCED_APPLY_REQUIRED/);
  await assert.rejects(v("select request_upgrade_cancellation($1,$2) v",[shop,topup]),/BILLING_FENCED_CANCEL_REQUIRED/);
  await assert.rejects(v("select billing_private.ai_observe_topup($1,'pay_topup','cus_roberto',990,'sandbox','RECEIVED') v",[topup]),/permission denied/);
  assert.equal(await enqueue("evt_first"),true);
  assert.equal(await enqueue("evt_first"),true);
  await assert.rejects(enqueue("evt_first","pay_other"),/BILLING_EVENT_COLLISION/);
  await assert.rejects(enqueue("evt_bad_account","pay_roberto",id(99)),/BILLING_INBOX_INVALID/);
  const first=await claim();assert.equal(first.paymentId,"pay_roberto");
  await assert.rejects(v("select billing_finish_job('sandbox',$1,$2::bigint,$3::uuid,'done',null) v",[account,first.id,first.leaseId]),/BILLING_FENCED_APPLY_REQUIRED/);
  await db.exec("reset role;update billing_private.jobs set lease_until=clock_timestamp()-interval '1 second' where kind='payment' and state='processing';set role service_role");
  const second=await claim();assert.notEqual(second.leaseId,first.leaseId);
  assert.equal(await apply(first),"lease_lost");
  assert.equal(await apply(second),"applied");
  assert.equal(await apply(second),"lease_lost");
  assert.equal(await v("select status v from public.billing_charges where provider_payment_id='pay_roberto'"),"paid");
  await enqueue("evt_dispute");assert.equal(await apply(await claim(),{status:"CHARGEBACK_DISPUTE"}),"observed");
  assert.equal(await v("select status v from public.billing_charges where provider_payment_id='pay_roberto'"),"paid");
  await enqueue("evt_won");assert.equal(await apply(await claim()),"observed");
  await enqueue("evt_won_confirmed");assert.equal(await apply(await claim()),"applied");
  await enqueue("evt_partial");assert.equal(await apply(await claim(),{status:"PARTIALLY_REFUNDED",refundDoneCents:100,refundItems:[{status:"DONE",cents:100}]}),"observed");
  assert.equal(await v("select status v from public.billing_charges where provider_payment_id='pay_roberto'"),"paid");
  await enqueue("evt_full");assert.equal(await apply(await claim(),{status:"REFUNDED",refundDoneCents:500,refundItems:[{status:"DONE",cents:500}]}),"applied");
  assert.equal(await v("select status v from public.billing_charges where provider_payment_id='pay_roberto'"),"reversed");
  await enqueue("evt_topup","pay_topup");
  const ai={paymentId:"pay_topup",subscription:null,externalReference:"katalu-ai-"+topup,amountCents:990,originalAmountCents:990};
  const before=Number(await v("select coalesce((select balance_cents from public.ai_wallets where store_id=$1),0) v",[shop]));
  assert.equal(await apply(await claim(),ai),"applied");
  await enqueue("evt_topup_again","pay_topup");assert.equal(await apply(await claim(),ai),"applied");
  assert.equal(Number(await v("select balance_cents v from public.ai_wallets where store_id=$1",[shop])),before+990);
  assert.equal(Number(await v("select count(*) v from public.ai_topup_events where topup_id=$1 and event='credit'",[topup])),1);
  const partial={...ai,status:"PARTIALLY_REFUNDED",refundDoneCents:100,refundItems:[{status:"DONE",cents:100}]};
  await enqueue("evt_ai_refund","pay_topup");assert.equal(await apply(await claim(),partial),"applied");
  await enqueue("evt_ai_refund_dup","pay_topup");assert.equal(await apply(await claim(),partial),"applied");
  assert.equal(Number(await v("select balance_cents v from public.ai_wallets where store_id=$1",[shop])),before+890);
  assert.equal(Number(await v("select sum(amount_cents) v from public.ai_topup_events where topup_id=$1 and event='refund_debit'",[topup])),100);
  await enqueue("evt_ai_full","pay_topup");assert.equal(await apply(await claim(),{...ai,status:"REFUNDED",refundDoneCents:990,refundItems:[{status:"DONE",cents:990}]}),"applied");
  assert.equal(Number(await v("select balance_cents v from public.ai_wallets where store_id=$1",[shop])),before);
  const domain=await claim("domain");assert.ok(domain);
  assert.equal(await v("select billing_finish_job('sandbox',$1,$2::bigint,$3::uuid,'retry','EFFECT_RETRY') v",[account,domain.id,domain.leaseId]),true);
  assert.equal(await v("select billing_seed_scan('sandbox',$1,'known_payment') v",[account]),1);
 }finally{await db.close()}
});
