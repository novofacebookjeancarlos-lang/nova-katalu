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




test("webhook mantém preço antigo e ativa plano novo somente após pagamento verificado",async()=>{
  const db=new PGlite();
  try{
    await setup(db);
    await db.exec(await readFile("docs/personalized-plans-schema.proposed.sql","utf8"));
    await db.exec(await readFile("docs/personalized-invoice.proposed.sql","utf8"));
    await db.exec(await readFile("docs/personalized-coverage.proposed.sql","utf8"));
    const contract=(await db.query("select id from subscriptions where store_id=$1",[a])).rows[0].id;
    const t=(await db.query(`insert into personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,max_products,max_photos_per_product,base_cents,monthly_cents)
      values($1,$2,'plan',1,'fixture',(now() at time zone 'America/Sao_Paulo')::date,'catalog',50,5,1490,1490) returning id`,[contract,a])).rows[0].id;
    await db.query("insert into personalized_contract_state(contract_id,store_id,pending_terms_id) values($1,$2,$3)",[contract,a,t]);
    const settle=async(event,sub,pay,amount,outcome,offset=0,days=0)=>(await db.query(`select apply_billing_snapshot($1,$2,$3,$4,(now() at time zone 'America/Sao_Paulo')::date+$7::int,$5,now()+$6::int*interval '1 second') ok`,
      [event,sub,pay,amount,outcome,offset,days])).rows[0].ok;
    assert.equal(await settle("evt_prod","sub_plan_a","pay_1",1490,"paid"),false);
    assert.equal(await settle("evt_legacy","sub_plan_b","pay_legacy",500,"paid"),true);
    await db.exec("update platform_billing_environment set environment='sandbox'; update subscriptions set provider_environment='sandbox' where store_id='"+a+"'");
    assert.equal(await settle("evt_wrong","sub_plan_a","pay_1",500,"paid"),false);
    assert.equal(await settle("evt_pending","sub_plan_a","pay_1",1490,"pending"),true);
    assert.equal((await db.query("select status from subscriptions where id=$1",[contract])).rows[0].status,"pending");
    assert.equal(await settle("evt_paid","sub_plan_a","pay_1",1490,"paid",1),true);
    assert.equal(await settle("evt_paid","sub_plan_a","pay_1",1490,"paid",1),true);
    assert.equal((await db.query("select active_terms_id from personalized_contract_state where contract_id=$1",[contract])).rows[0].active_terms_id,t);
    assert.deepEqual((await db.query("select status,monthly_cents from subscriptions where id=$1",[contract])).rows[0],{status:"active",monthly_cents:1490});
    assert.equal(await settle("evt_future","sub_plan_a","pay_future",1490,"paid",2,30),true);
    assert.equal(await settle("evt_refund","sub_plan_a","pay_1",1490,"reversed",3),true);
    assert.equal((await db.query("select status from subscriptions where id=$1",[contract])).rows[0].status,"suspended");
    assert.equal((await db.query("select status,monthly_cents from subscriptions where store_id=$1",[b])).rows[0].monthly_cents,500);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await assert.rejects(settle("evt_fake","sub_plan_a","pay_1",1490,"paid"),/permission denied/);
    await db.exec("reset role");
  }finally{await db.close()}
});
