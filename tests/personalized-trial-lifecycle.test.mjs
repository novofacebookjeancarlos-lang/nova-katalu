import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { historicalMigrationFiles } from "./fixtures/historical-migrations.mjs";
import { PGlite } from "@electric-sql/pglite";

const a = "20000000-0000-4000-8000-000000000001";
const b = "20000000-0000-4000-8000-000000000002";
const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";

async function setup(db) {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true)) $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid(),auth.jwt() to authenticated;
    insert into auth.users(id,email) values ('${owner}','a@example.invalid'),('${other}','b@example.invalid');`);
  for (const file of await historicalMigrationFiles())
    await db.exec(await readFile("supabase/migrations/" + file,"utf8"));
  await db.query("insert into stores(id,owner_id,slug,onboarding_step) values($1,$2,'loja-a',6),($3,$4,'loja-b',6)",[a,owner,b,other]);
  await db.query("select ensure_plan_contract($1,500)",[a]);
  await db.query("select ensure_plan_contract($1,999)",[a]);
  await db.query("select ensure_plan_contract($1,500)",[b]);
  await db.query(`update subscriptions set provider_id='sub_plan_a',customer_ref='cus_a',provider_environment='production'
    where store_id=$1 and kind='plan'`,[a]);
  await db.query(`update subscriptions set provider_id='sub_plan_b',customer_ref='cus_b',provider_environment='production'
    where store_id=$1 and kind='plan'`,[b]);
}








test("teste grátis exige recorrência confirmada, 3/7 dias e reativação manual",async()=>{
 const db=new PGlite();
 try{
  await setup(db);
  const terms={kind:"plan",price_table_version:"personalized-2026-12-03-v2",sales_mode:"catalog",max_products:50,max_photos_per_product:5,base_cents:1490,product_cents:0,photo_cents:0,rounding_cents:0,monthly_cents:1490};
  await db.exec("update auth.users set email_confirmed_at=now(),created_at=now();update personalized_trial_campaign set enabled=true,eligible_from=now()-interval '1 day'");
  await db.query("update subscriptions set provider_id=null,customer_ref=null where store_id=$1",[a]);
  const start=async()=>(await db.query("select start_personalized_trial($1,$2,$3::jsonb) result",[a,owner,JSON.stringify(terms)])).rows[0].result;
  const tr=await start();assert.deepEqual(await start(),tr);
  assert.equal(Date.parse(tr.endsAt)-Date.parse(tr.startedAt),30*86400000);
  const state=async()=>(await db.query("select personalized_billing_status($1) state",[a])).rows[0].state;
  const publicAccess=async()=>(await db.query("select store_access_allowed($1) allowed",[a])).rows[0].allowed;
  assert.equal(await state(),"preparing");assert.equal(await publicAccess(),false);
  await db.query("update subscriptions set provider_id='sub_trial',customer_ref='cus_trial' where store_id=$1",[a]);
  const confirm=(n)=>db.query("select confirm_trial_billing($1,$2,'sub_trial',$3,(select first_due_on from subscriptions where store_id=$1)) ok",[a,owner,n]);
  assert.equal((await confirm(500)).rows[0].ok,false);
  assert.equal((await confirm(1490)).rows[0].ok,true);assert.equal(await state(),"trial");assert.equal(await publicAccess(),true);
  await db.query("insert into platform_admins(user_id) values($1)",[other]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  await db.query("select set_config('request.jwt.claim.aal','aal2',false)");
  const details=(await db.query("select control_store_courtesy($1) result",[a])).rows[0].result;
  assert.equal(details.access_state,"trial");
  assert.equal(details.trial.billing_ready,true);
  assert.equal(details.selection.monthly_cents,1490);
  assert.equal(details.selection.products,50);
  assert.equal(details.selection.photos,5);
  assert.deepEqual(details.usage,{products:0,photos:0});
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await assert.rejects(db.query("select control_store_courtesy($1)",[a]),/permission denied|insufficient_privilege/);
  await db.query("select set_config('request.jwt.claim.sub','',false)");

  assert.equal((await db.query("select product_limit from personalized_private.current_limits($1)",[a])).rows[0].product_limit,50);
  await db.query("insert into products(store_id,name,description,price_cents,photos) values($1,'Produto','',100,array['foto'])",[a]);
  await assert.rejects(db.query("insert into products(store_id,name,description,price_cents,photos) values($1,'Excesso','',100,array['1','2','3','4','5','6'])",[a]),/Limite de fotos/);
  await db.query("insert into products(store_id,name,description,price_cents) select $1,'P'||n,'',100 from generate_series(1,49) n",[a]);
  await assert.rejects(db.query("insert into products(store_id,name,description,price_cents) values($1,'Excesso','',100)",[a]),/Limite de produtos/);
  assert.equal((await db.query("select product_count from personalized_usage_counters where store_id=$1",[a])).rows[0].product_count,50);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  const panel=async()=>(await db.query("select merchant_paid_access($1) allowed",[a])).rows[0].allowed;
  assert.equal(await panel(),true);
  assert.deepEqual((await db.query("select merchant_plan_limits($1) result",[a])).rows[0].result,{maxProducts:50,maxPhotos:5,productCount:50});
  await assert.rejects(db.query("select merchant_plan_limits($1)",[b]),/Acesso ao painel/);
  const age=async(days)=>{await db.query("update personalized_trials set started_at=now()-interval '720 hours'-$2*interval '1 day',ends_at=now()-$2*interval '1 day',first_due_on=((now()-$2*interval '1 day') at time zone 'America/Sao_Paulo')::date where store_id=$1",[a,days]);await db.query("update subscriptions set first_due_on=(select first_due_on from personalized_trials where store_id=$1) where store_id=$1",[a]);};
  await age(1);assert.equal(await state(),"grace_public");assert.equal(await publicAccess(),true);assert.equal(await panel(),true);
  await age(3);assert.equal(await state(),"grace_panel");assert.equal(await publicAccess(),false);assert.equal(await panel(),true);
  await age(7);assert.equal(await state(),"support_locked");assert.equal(await panel(),false);assert.equal(await publicAccess(),false);
  assert.equal((await db.query("select expire_personalized_plans(200) n")).rows[0].n,1);
  assert.equal((await db.query("select expire_personalized_plans(200) n")).rows[0].n,0);
  await assert.rejects(db.query("select personalized_private.release_support_lock($1)",[owner]),/Regularize/);
  // Simulate the original terms having been contracted before the artificially advanced due date.
  await db.query("update personalized_contract_terms set effective_from=(select first_due_on from subscriptions where store_id=$1) where store_id=$1",[a]);
  const settle=amount=>db.query("select apply_billing_snapshot('evt_late','sub_trial','pay_late',$1,(select first_due_on from subscriptions where store_id=$2),'paid',now()) ok",[amount,a]);
  assert.equal((await settle(500)).rows[0].ok,false);assert.equal((await settle(1490)).rows[0].ok,true);
  assert.equal(await state(),"support_locked");assert.equal(await panel(),false);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
  const releaseQueue=async()=>(await db.query("select control_billing_reconciliation(1,'release') as queue")).rows[0].queue;
  assert.ok((await releaseQueue()).rows.some(row=>row.payment_id==="pay_late"&&row.can_reconcile));
  await db.query("select personalized_private.release_support_lock($1)",[owner]);
  assert.ok(!(await releaseQueue()).rows.some(row=>row.payment_id==="pay_late"));
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  assert.equal(await state(),"current");assert.equal(await panel(),true);assert.equal(await publicAccess(),true);
  assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1",[b])).rows[0].monthly_cents,500);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select confirm_trial_billing($1,$2,'sub_trial',1490,current_date)",[a,owner]),/permission denied/);
 }finally{await db.close()}
});

test("Katálu IA: free trial can reserve image and text credits; unpaid, expired and foreign tenants cannot",async()=>{
 const db=new PGlite();
 try{
  await setup(db);
  const terms={kind:"plan",price_table_version:"personalized-2026-12-03-v2",sales_mode:"catalog",max_products:50,max_photos_per_product:5,base_cents:1490,product_cents:0,photo_cents:0,rounding_cents:0,monthly_cents:1490};
  await db.exec("update auth.users set email_confirmed_at=now(),created_at=now();update personalized_trial_campaign set enabled=true,eligible_from=now()-interval '1 day';update ai_config set enabled=true,paid_enabled=true,topups_enabled=true,pilot_only=false,metered_enabled=true");
  await db.query("update subscriptions set provider_id=null,customer_ref=null where store_id=$1",[a]);
  const access=async(shop=a,actor=owner)=>(await db.query("select ai_merchant_access($1,$2) ok",[shop,actor])).rows[0].ok;
  const id=n=>"30000000-0000-4000-8000-"+String(n).padStart(12,"0");
  const reserve=(n,mode="studio",goal="product",actor=owner)=>db.query("select ai_reserve_metered_v2($1,$2,$3,$4,$5,$6,'teste',null,null) result",[a,actor,id(n),id(100+n),mode,goal]);
  const credit=async()=>(await db.query("select ai_credit_state($1) result",[a])).rows[0].result;
  assert.equal(await access(),false);
  await assert.rejects(reserve(1),/AI_ACCESS/);
  await db.query("select start_personalized_trial($1,$2,$3::jsonb)",[a,owner,JSON.stringify(terms)]);
  assert.equal(await access(),false);
  await db.query("update subscriptions set provider_id='sub_trial',customer_ref='cus_trial' where store_id=$1",[a]);
  await db.query("select confirm_trial_billing($1,$2,'sub_trial',1490,(select first_due_on from subscriptions where store_id=$1))",[a,owner]);
  assert.equal(await access(),true);
  assert.equal(await access(a,other),false);
  assert.equal(await access(b,other),false);
  await db.exec("set role authenticated");
  await assert.rejects(access(),/permission denied/);
  await assert.rejects(reserve(2),/permission denied/);
  await db.exec("reset role;set role service_role");
  await assert.rejects(reserve(3,"studio","product",other),/AI_ACCESS/);
  const before=await credit();
  assert.equal(before.free_credits,2083);
  const image=(await reserve(4)).rows[0].result;
  assert.equal(image.reserved,true);
  assert.equal((await credit()).free_credits,before.free_credits-image.reserved_credits);
  assert.equal((await credit()).balance_credits,before.balance_credits);
  await db.query("select ai_finish_metered($1,$2,false,null,null,null,null,'{}'::jsonb)",[a,id(4)]);
  assert.deepEqual(await credit(),before);
  assert.equal((await reserve(5,"assistant","chat")).rows[0].result.reserved,true);
  await db.query("select ai_finish_metered($1,$2,false,null,null,null,null,'{}'::jsonb)",[a,id(5)]);
  await db.exec("reset role");
  await db.query("update stores set suspended_at=now() where id=$1",[a]);
  assert.equal(await access(),false);
  await assert.rejects(reserve(6),/AI_ACCESS/);
  await db.query("update stores set suspended_at=null where id=$1",[a]);
  await db.query("update auth.users set email_confirmed_at=null where id=$1",[owner]);
  assert.equal(await access(),false);
  await db.query("update auth.users set email_confirmed_at=now() where id=$1",[owner]);
  await db.query("update personalized_trials set started_at=now()-interval '31 days',ends_at=now()-interval '1 day',first_due_on=(now() at time zone 'America/Sao_Paulo')::date-1 where store_id=$1",[a]);
  await db.query("update subscriptions set first_due_on=(select first_due_on from personalized_trials where store_id=$1) where store_id=$1",[a]);
  assert.equal(await access(),false);
  await assert.rejects(reserve(7),/AI_ACCESS/);
  await db.query("update personalized_contract_terms set effective_from=(select first_due_on from subscriptions where store_id=$1) where store_id=$1",[a]);
  assert.equal((await db.query("select apply_billing_snapshot('evt_ai_trial','sub_trial','pay_ai_trial',1490,(select first_due_on from subscriptions where store_id=$1),'paid',now()) ok",[a])).rows[0].ok,true);
  assert.equal(await access(),true);
  assert.deepEqual(await credit(),before);
 }finally{await db.close()}
});
