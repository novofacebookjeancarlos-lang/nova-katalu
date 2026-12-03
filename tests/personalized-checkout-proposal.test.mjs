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





test("reserva inicial é idempotente e não substitui clientes existentes",async()=>{
  const db=new PGlite();
  try{
    await setup(db);
    // Banco descartável: simula retirada do índice de compatibilidade com o Worker anterior.
    await db.exec("drop index if exists public.subscriptions_legacy_store_unique");
    for(const file of ["schema","invoice","coverage","checkout"]){
      const path=file==="schema"?"docs/personalized-plans-schema.proposed.sql":"docs/personalized-"+file+".proposed.sql";
      await db.exec(await readFile(path,"utf8"));
    }
    const plan={kind:"plan",price_table_version:"fixture",sales_mode:"catalog",max_products:50,max_photos_per_product:5,base_cents:1490,product_cents:0,photo_cents:0,rounding_cents:0,monthly_cents:1490};
    const reserve=async(shop=a,actor=owner,terms=plan)=>(await db.query("select reserve_personalized_initial($1,$2,$3::jsonb) id",[shop,actor,JSON.stringify(terms)])).rows[0].id;
    await assert.rejects(reserve(),/indisponível/);
    await db.exec("update platform_billing_environment set environment='sandbox'");
    await assert.rejects(reserve(),/Contrato anterior preservado/);
    await db.query("update subscriptions set provider_id=null,customer_ref=null where store_id=$1",[a]);
    await assert.rejects(reserve(a,other),/Loja ou modalidade/);
    const id=await reserve();
    assert.equal(await reserve(),id);
    assert.equal((await db.query("select monthly_cents,provider_environment,status from subscriptions where id=$1",[id])).rows[0].monthly_cents,1490);
    await assert.rejects(reserve(a,owner,{...plan,max_products:150}),/Contrato já reservado/);
    await assert.rejects(db.query("update subscriptions set monthly_cents=500 where id=$1",[id]),/protegido/);
    assert.equal((await db.query("select count(*)::int n from personalized_contract_terms where contract_id=$1",[id])).rows[0].n,1);
    await db.query("update subscriptions set customer_ref='cus_a' where id=$1",[id]);
    const video={kind:"video",price_table_version:"fixture",max_videos:10,max_views_per_cycle:3000,video_hosting_cents:490,video_views_cents:990,monthly_cents:1480};
    const v=await reserve(a,owner,video);
    assert.notEqual(v,id);assert.equal(await reserve(a,owner,video),v);
    assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1 and kind='plan'",[b])).rows[0].monthly_cents,500);
    await db.exec("set role authenticated");
    await assert.rejects(reserve(),/permission denied/);
    await db.exec("reset role");
  }finally{await db.close()}
});
