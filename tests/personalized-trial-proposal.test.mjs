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






test("cortesia ilimitada para novos clientes, 30 dias imutáveis, sem cobrança ou auto-renovação fictícia",async()=>{
  const db=new PGlite();
  try{
    await setup(db);
    for(const file of ["schema","invoice","coverage","checkout","usage","trial"]){
      const path=file==="schema"?"docs/personalized-plans-schema.proposed.sql":"docs/personalized-"+file+".proposed.sql";
      await db.exec(await readFile(path,"utf8"));
    }
    const plan={kind:"plan",price_table_version:"fixture",sales_mode:"catalog",max_products:50,max_photos_per_product:5,base_cents:1490,product_cents:0,photo_cents:0,rounding_cents:0,monthly_cents:1490};
    const start=async(shop=a,actor=owner,terms=plan)=>(await db.query("select start_personalized_trial($1,$2,$3::jsonb) result",[shop,actor,JSON.stringify(terms)])).rows[0].result;
    const access=async(shop=a)=>(await db.query("select personalized_trial_access($1) allowed",[shop])).rows[0].allowed;
    await assert.rejects(start(),/indisponível/);
    await db.exec("update platform_billing_environment set environment='sandbox'; update auth.users set email_confirmed_at=now(),created_at=now();");
    await assert.rejects(start(),/Campanha/);
    await db.exec("update personalized_trial_campaign set enabled=true,eligible_from=now()-interval '1 day'");
    await assert.rejects(start(),/Contrato anterior/);
    await db.exec("update subscriptions set provider_id=null,customer_ref=null");
    await assert.rejects(start(a,other),/Loja indisponível/);
    const tr=await start();
    assert.equal(Date.parse(tr.endsAt)-Date.parse(tr.startedAt),30*86400000);
    assert.equal(tr.monthlyCents,1490);
    assert.deepEqual(await start(),tr,"repetição não estende a cortesia");
    await assert.rejects(start(a,owner,{...plan,max_products:150}),/outro plano/);
    await db.exec("update personalized_trial_campaign set enabled=false");
    await assert.rejects(start(b,other),/Campanha/);
    assert.equal(await access(),true);assert.equal(await access(b),false);
    await db.exec("update personalized_trial_campaign set enabled=true");
    const second=await start(b,other);
    assert.equal(Date.parse(second.endsAt)-Date.parse(second.startedAt),30*86400000);
    assert.equal(await access(b),true);
    assert.equal((await db.query("select count(*)::int n from personalized_trials")).rows[0].n,2);
    assert.equal((await db.query("select count(*)::int n from information_schema.columns where table_name='personalized_trial_campaign' and column_name='max_grants'")).rows[0].n,0);
    await db.exec("update personalized_trial_campaign set enabled=false");
    assert.equal(await access(),true);assert.equal(await access(b),true);
    assert.equal((await db.query("select store_access_allowed($1) allowed",[a])).rows[0].allowed,true);
    await db.query("insert into products(store_id,name,description,price_cents,photos) values($1,'Produto','',100,array['foto'])",[a]);
    assert.equal((await db.query("select product_count from personalized_usage_counters where store_id=$1",[a])).rows[0].product_count,1);
    const bigger={...plan,max_products:150,product_cents:300,monthly_cents:1790};
    const upgrade=async(terms)=>(await db.query("select upgrade_personalized_trial($1,$2,$3::jsonb) result",[a,owner,JSON.stringify(terms)])).rows[0].result;
    assert.equal((await upgrade(bigger)).endsAt,tr.endsAt);
    assert.equal((await upgrade(bigger)).monthlyCents,1790);
    await assert.rejects(upgrade(plan),/Somente upgrade/);
    assert.equal((await db.query("select count(*)::int n from billing_charges")).rows[0].n,0);
    assert.deepEqual((await db.query("select provider_id,paid_until,status from subscriptions where store_id=$1",[a])).rows[0],{provider_id:null,paid_until:null,status:"pending"});
    const convert=async(cents)=>(await db.query("select prepare_personalized_trial_conversion($1,$2,$3) id",[a,owner,cents])).rows[0].id;
    await assert.rejects(convert(1790),/indisponível/);
    await assert.rejects(db.query("update stores set sales_mode='storefront' where id=$1",[a]),/upgrade autorizado/);
    await db.exec("update personalized_trials set started_at=now()-interval '721 hours',ends_at=now()-interval '1 hour',first_due_on=((now()-interval '1 hour') at time zone 'America/Sao_Paulo')::date where store_id='"+a+"'");
    assert.equal(await access(),false);
    await assert.rejects(convert(1490),/divergente/);
    const converted=await convert(1790);assert.equal(await convert(1790),converted);
    assert.equal((await db.query("select monthly_cents from subscriptions where id=$1",[converted])).rows[0].monthly_cents,1790);
    assert.equal((await db.query("select store_access_allowed($1) allowed",[a])).rows[0].allowed,false);
    await assert.rejects(db.query("insert into products(store_id,name,description,price_cents) values($1,'Novo','',100)",[a]),/sem cobertura/);
    assert.equal((await start(a,owner,bigger)).endsAt,(await db.query("select to_jsonb(ends_at) as t from personalized_trials where store_id=$1",[a])).rows[0].t);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
    assert.equal((await db.query("select count(*)::int n from personalized_trials where store_id=$1",[a])).rows[0].n,0);
    assert.equal((await db.query("select count(*)::int n from personalized_trials where store_id=$1",[b])).rows[0].n,1);
    await assert.rejects(start(),/permission denied/);
    await db.exec("reset role");
  }finally{await db.close()}
});
