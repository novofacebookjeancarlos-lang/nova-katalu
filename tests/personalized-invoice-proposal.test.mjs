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



test("fatura personalizada preserva revisão e rejeita eventos cruzados, adulterados e produção",async()=>{
  const db=new PGlite();
  try{
    await setup(db);
    await db.exec(await readFile("docs/personalized-plans-schema.proposed.sql","utf8"));
    await db.exec(await readFile("docs/personalized-invoice.proposed.sql","utf8"));
    const ca=(await db.query("select id from subscriptions where store_id=$1",[a])).rows[0].id;
    const cb=(await db.query("select id from subscriptions where store_id=$1",[b])).rows[0].id;
    const create=async(contract,shop,rev,cents,days)=>(await db.query(`insert into personalized_contract_terms
      (contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,max_products,max_photos_per_product,base_cents,monthly_cents)
      values($1,$2,'plan',$3,'fixture',current_date+$5::int,'catalog',50,5,$4,$4) returning id`,[contract,shop,rev,cents,days])).rows[0].id;
    const old=await create(ca,a,1,1490,0);
    const next=await create(ca,a,2,1990,30);
    const foreign=await create(cb,b,1,1490,0);
    await db.query("insert into personalized_contract_state(contract_id,store_id,active_terms_id,pending_terms_id) values($1,$2,$3,$4)",[ca,a,old,next]);
    await db.query("insert into personalized_contract_state(contract_id,store_id,active_terms_id) values($1,$2,$3)",[cb,b,foreign]);
    const record=async({shop=a,contract=ca,terms=old,sub="sub_plan_a",pay="pay_1",event="evt_1",amount=1490,days=0,outcome="pending",offset=0}={})=>
      (await db.query(`select record_personalized_invoice($1,$2,$3,$4,$5,$6,$7,current_date+$8::int,$9,now()+$10::int*interval '1 second') ok`,
        [shop,contract,terms,sub,pay,event,amount,days,outcome,offset])).rows[0].ok;
    assert.equal(await record(),false,"produção não permitida");
    await db.exec("update subscriptions set provider_environment='sandbox'");
    assert.equal(await record({amount:1}),false);
    assert.equal(await record({terms:foreign}),false);
    assert.equal(await record({terms:next,amount:1990}),false,"revisão não vigente na data");
    assert.equal(await record(),true);
    assert.equal(await record(),true,"evento repetido");
    assert.equal(await record({event:"evt_paid",outcome:"paid",offset:1}),true);
    assert.equal(await record({event:"evt_stale",outcome:"late",offset:-60}),true);
    assert.equal((await db.query("select status from billing_charges where provider_payment_id='pay_1'")).rows[0].status,"paid");
    assert.equal(await record({event:"evt_shift",days:1}),false);
    assert.equal(await record({event:"evt_cross",shop:b,contract:cb,terms:foreign,sub:"sub_plan_b"}),false);
    assert.equal(await record({event:"evt_new",pay:"pay_2",days:30}),false,"nova fatura não usa revisão antiga");
    assert.equal(await record({event:"evt_new",pay:"pay_2",days:30,terms:next,amount:1990}),true);
    await db.query("update subscriptions set monthly_cents=1990 where id=$1",[ca]);
    await db.query("update personalized_contract_state set active_terms_id=$1,pending_terms_id=null where contract_id=$2",[next,ca]);
    assert.equal(await record({event:"evt_refund",outcome:"reversed",offset:2}),true,"fatura antiga mantém seu preço");
    assert.equal((await db.query("select status from billing_charges where provider_payment_id='pay_1'")).rows[0].status,"reversed");
    assert.equal((await db.query("select status from subscriptions where id=$1",[ca])).rows[0].status,"pending","não concede direito");
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await assert.rejects(record({event:"evt_fake"}),/permission denied/);
    await db.exec("reset role");
  }finally{await db.close()}
});
