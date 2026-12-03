import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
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
  for (const file of (await readdir("supabase/migrations")).filter(x=>x.endsWith(".sql") && !x.includes("personalized_plans_inactive_foundation")).sort())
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


test("proposta de planos preserva contratos e faturas e impede mistura de lojas",async()=>{
  const db=new PGlite();
  try {
    await setup(db);
    // Banco descartável: simula retirada do índice de compatibilidade com o Worker anterior.
    await db.exec("drop index if exists public.subscriptions_legacy_store_unique");
    await db.query("select apply_billing_snapshot('evt_base','sub_plan_a','pay_base',500,current_date,'paid',now())");
    const oldContracts=(await db.query("select * from subscriptions order by id")).rows;
    const oldCharges=(await db.query("select * from billing_charges order by provider_payment_id")).rows;
    await db.exec(await readFile("docs/personalized-plans-schema.proposed.sql","utf8"));
    assert.deepEqual((await db.query("select * from subscriptions order by id")).rows,oldContracts);
    assert.deepEqual((await db.query("select provider_payment_id,store_id,amount_cents,due_on,status,observed_at,entitlement_id from billing_charges order by provider_payment_id")).rows,oldCharges);
    assert.equal((await db.query("select count(*)::int n from legacy_lifetime_grants")).rows[0].n,0);
    assert.equal((await db.query("select count(*)::int n from addon_catalog where kind='video'")).rows[0].n,0);
    const contractA=oldContracts.find(x=>x.store_id===a).id;
    const contractB=oldContracts.find(x=>x.store_id===b).id;
    const makeTerms=async(contract,shop,revision,baseCents=1490,monthly=1490)=>
      (await db.query(`insert into personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,max_products,max_photos_per_product,base_cents,monthly_cents)
      values($1,$2,'plan',$3,'fixture-v1',current_date,'catalog',50,5,$4,$5) returning id`,[contract,shop,revision,baseCents,monthly])).rows[0].id;
    const termsA=await makeTerms(contractA,a,1);
    const termsB=await makeTerms(contractB,b,1);
    await assert.rejects(makeTerms(contractA,b,2),/foreign key/);
    await assert.rejects(makeTerms(contractA,a,2,1490,1),/check constraint/);
    await assert.rejects(makeTerms(contractA,a,1),/unique constraint/);
    await db.query("insert into personalized_contract_state(contract_id,store_id,pending_terms_id) values($1,$2,$3)",[contractA,a,termsA]);
    await assert.rejects(db.query("update personalized_contract_state set pending_terms_id=$1 where contract_id=$2",[termsB,contractA]),/foreign key/);
    // Existing charge cannot be reinterpreted as a newer, more expensive plan.
    await assert.rejects(db.query("update billing_charges set personalized_terms_id=$1 where provider_payment_id='pay_base'",[termsA]),/foreign key/);
    await assert.rejects(db.query("update billing_charges set personalized_terms_id=$1 where provider_payment_id='pay_base'",[termsB]),/foreign key/);
    await db.query("insert into personalized_usage_counters(store_id,product_count) values($1,0),($2,0)",[a,b]);
    await db.query("insert into legacy_lifetime_grants(store_id,max_products,max_photos_per_product,sales_mode,granted_by,evidence_reference) values($1,5000,5,'catalog',$2,'fixture')",[b,owner]);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    assert.deepEqual((await db.query("select store_id from personalized_contract_terms")).rows,[{store_id:a}]);
    assert.deepEqual((await db.query("select store_id from personalized_usage_counters")).rows,[{store_id:a}]);
    await assert.rejects(db.query("update personalized_contract_terms set max_products=9999"),/permission denied/);
    await assert.rejects(db.query("select * from legacy_lifetime_grants"),/permission denied/);
    await assert.rejects(db.query("insert into personalized_usage_counters(store_id) values($1)",[a]),/permission denied/);
    await db.exec("reset role; set role service_role");
    await assert.rejects(db.query("update personalized_contract_terms set monthly_cents=1 where id=$1",[termsA]),/permission denied/);
    await assert.rejects(db.query("delete from personalized_contract_terms where id=$1",[termsA]),/permission denied/);
    await db.exec("reset role; set role anon");
    await assert.rejects(db.query("select * from personalized_contract_terms"),/permission denied/);
    await db.exec("reset role");
  }finally{await db.close()}
});

test("proposta de vídeo valida duração, vínculo e franquia contratada",async()=>{
  const db=new PGlite();
  try{
    await setup(db);
    await db.exec("drop index if exists public.subscriptions_legacy_store_unique");
    await db.exec(await readFile("docs/personalized-plans-schema.proposed.sql","utf8"));
    const contract=(await db.query(`insert into subscriptions(store_id,kind,monthly_cents,customer_ref,first_due_on,billing_anchor_day,renewal_due_on)
      values($1,'video',1480,'cus_a',current_date,extract(day from current_date)::smallint,current_date) returning id`,[a])).rows[0].id;
    const terms=(await db.query(`insert into personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,max_videos,max_views_per_cycle,video_hosting_cents,video_views_cents,monthly_cents)
      values($1,$2,'video',1,'fixture-v1',current_date,10,3000,490,990,1480) returning id`,[contract,a])).rows[0].id;
    const product=(await db.query("insert into products(store_id,name,description,price_cents,photos) values($1,'Exemplo','',100,array[]::text[]) returning id",[b])).rows[0].id;
    await assert.rejects(db.query("insert into personalized_videos(store_id,product_id,status) values($1,$2,'reserved')",[a,product]),/foreign key/);
    await assert.rejects(db.query("insert into personalized_videos(store_id,status,cloudflare_uid,duration_seconds) values($1,'ready','fixture-long',10.001)",[a]),/check constraint/);
    await assert.rejects(db.query("insert into personalized_videos(store_id,status,cloudflare_uid) values($1,'ready','fixture-null')",[a]),/check constraint/);
    const video=(await db.query("insert into personalized_videos(store_id,status,cloudflare_uid,duration_seconds) values($1,'ready','fixture-video',10) returning id",[a])).rows[0].id;
    const foreignVideo=(await db.query("insert into personalized_videos(store_id,status) values($1,'reserved') returning id",[b])).rows[0].id;
    const createCycle=async(max)=>(await db.query(`insert into personalized_video_cycles(store_id,contract_id,terms_id,period_start,period_end,max_views)
      values($1,$2,$3,current_date,current_date+30,$4) returning id`,[a,contract,terms,max])).rows[0].id;
    await assert.rejects(createCycle(30000),/foreign key/);
    const cycle=await createCycle(3000);
    await assert.rejects(createCycle(3000),/unique constraint/);
    await db.query("insert into personalized_video_usage(store_id,cycle_id,video_id) values($1,$2,$3)",[a,cycle,video]);
    await assert.rejects(db.query("insert into personalized_video_usage(store_id,cycle_id,video_id) values($1,$2,$3)",[a,cycle,foreignVideo]),/foreign key/);
    assert.equal((await db.query("select upgrade_entitlement_allowed($1,'video') as allowed",[a])).rows[0].allowed,false);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
    assert.deepEqual((await db.query("select * from personalized_video_cycles")).rows,[]);
    await assert.rejects(db.query("select * from personalized_videos"),/permission denied/);
  }finally{await db.close()}
});
