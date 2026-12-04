import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { historicalMigrationFiles } from "./fixtures/historical-migrations.mjs";
import { PGlite } from "@electric-sql/pglite";

const a = "20000000-0000-4000-8000-000000000001";
const b = "20000000-0000-4000-8000-000000000002";
const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";

async function setup(db,commercialFixture=true,existingCommercial=false) {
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
  const migrations=await historicalMigrationFiles();
  // Production already applied purchases/shipments before the new upgrades migrations.
  const ordered=existingCommercial?[...migrations.filter(x=>x<"20261203121000"||x.startsWith("20261203130000_")||x.startsWith("20261203130001_")),...migrations.filter(x=>x>="20261203121000"&&!x.startsWith("20261203130000_")&&!x.startsWith("20261203130001_"))]:migrations;
  for (const file of ordered)
    await db.exec(await readFile("supabase/migrations/" + file,"utf8"));
  // Only the disposable test database simulates the future commercial cutover.
  if(commercialFixture) await db.exec("drop index public.subscriptions_legacy_store_unique");
  await db.query("insert into stores(id,owner_id,slug,onboarding_step) values($1,$2,'loja-a',6),($3,$4,'loja-b',6)",[a,owner,b,other]);
  await db.query("select ensure_plan_contract($1,500)",[a]);
  await db.query("select ensure_plan_contract($1,999)",[a]);
  await db.query("select ensure_plan_contract($1,500)",[b]);
  await db.query(`update subscriptions set provider_id='sub_plan_a',customer_ref='cus_a',provider_environment='production'
    where store_id=$1 and kind='plan'`,[a]);
  await db.query(`update subscriptions set provider_id='sub_plan_b',customer_ref='cus_b',provider_environment='production'
    where store_id=$1 and kind='plan'`,[b]);
}

const today = "(now() at time zone 'America/Sao_Paulo')::date";
async function settle(db,event,sub,payment,amount,status,due=today) {
  // due é somente uma expressão SQL constante da fixture, nunca entrada externa.
  const result=await db.query(`select apply_billing_snapshot($1,$2,$3,$4,${due},$5,now()) as ok`,[event,sub,payment,amount,status]);
  return result.rows[0].ok;
}
const allowed=async (db,shop,kind="domain")=>(await db.query("select upgrade_entitlement_allowed($1,$2) as allowed",[shop,kind])).rows[0].allowed;
const reserve=async (db,shop,kind="domain")=>(await db.query("select reserve_upgrade_contract($1,$2) as id",[shop,kind])).rows[0].id;
const baseAccess=async (db,shop)=>(await db.query("select store_access_allowed($1) as allowed",[shop])).rows[0].allowed;

test("ERP: tenant, consentimento, período e valores de pedidos, estoque e financeiro",async()=>{
 const db=new PGlite();try{
  await setup(db,false,true);
  await settle(db,"erp-base-a","sub_plan_a","erp-pay-a",500,"paid");
  await settle(db,"erp-base-b","sub_plan_b","erp-pay-b",500,"paid");
  await db.exec("update addon_catalog set feature_enabled=true where kind='erp_export'");
  await db.query("insert into store_addon_pilots(store_id,kind,expires_at,granted_by,reason) values($1,'erp_export',now()+interval '1 day',$2,'Teste')",[a,other]);
  const p="30000000-0000-4000-8000-000000000001",v="30000000-0000-4000-8000-000000000002";
  await db.query("insert into products(id,store_id,name,price_cents,visible) values($1,$2,'Produto A',1200,true)",[p,a]);
  await db.query("insert into variants(id,store_id,product_id,label,stock) values($1,$2,$3,'Padrão',5)",[v,a,p]);
  await db.query("insert into customers(store_id,name,email) values($1,'PRIVADO A','a@example.invalid'),($2,'PRIVADO B','b@example.invalid')",[a,b]);
  const items=JSON.stringify([{variant:v,name:"Produto A",label:"Padrão",quantity:2,price_cents:1200}]);
  await db.query("insert into orders(store_id,request_id,channel,status,buyer,total_cents,items,confirmed_at,shipping_cents) values($1,gen_random_uuid(),'whatsapp','requested','PRIVADO A',2600,$3::jsonb,now(),200),($2,gen_random_uuid(),'whatsapp','requested','PRIVADO B',9999,'[]'::jsonb,now(),0)",[a,b,items]);
  const run=async(kind,people=false,shop=a,actor=owner)=>(await db.query("select erp_export_snapshot($1,$2,$3,current_date-2,current_date+1,$4) result",[shop,actor,kind,people])).rows[0].result;
  const orders=await run("orders");assert.equal(orders.count,1);assert.equal(orders.rows[0].total,2600);assert.equal(orders.rows[0].buyer,null);assert.equal(orders.rows[0].subtotal,2400);
  assert.equal((await run("orders",true)).rows[0].buyer,"PRIVADO A");
  assert.equal((await run("items")).rows[0].total_cents,2400);
  assert.equal((await run("products")).rows[0].stock,5);
  assert.equal((await run("finance")).rows[0].amount,2600);
  await assert.rejects(run("customers"),/ERP_CONSENT/);assert.equal((await run("customers",true)).count,1);
  await assert.rejects(run("orders",true,a,other),/ERP_ACCESS/);
  await assert.rejects(run("orders",true,b,other),/ERP_ACCESS/);
  await db.exec("set role authenticated");await assert.rejects(run("orders"),/permission denied/);await db.exec("reset role");
  await db.exec("update addon_catalog set feature_enabled=false where kind='erp_export'");await assert.rejects(run("orders"),/ERP_ACCESS/);
 }finally{await db.close();}
});
