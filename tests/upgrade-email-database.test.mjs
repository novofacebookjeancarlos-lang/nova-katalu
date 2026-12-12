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

test("outbox de upgrade é idempotente e não envia avisos da assinatura base",async()=>{
 const db=new PGlite();try{
 await setup(db,true,true);
 await db.query("update auth.users set email_confirmed_at=now() where id=$1",[owner]);
 await settle(db,"evt-email-base","sub_plan_a","pay-email-base",500,"paid");
 assert.equal((await db.query("select count(*)::int n from upgrade_email_outbox")).rows[0].n,0);
 await db.exec("update addon_catalog set feature_enabled=true,public_sale_enabled=true where kind='domain'");
 const id=await reserve(db,a);
 await db.query("update subscriptions set provider_id='sub_email_domain' where id=$1",[id]);
 await settle(db,"evt-email-invoice","sub_email_domain","pay-email-domain",499,"pending");
 await settle(db,"evt-email-invoice-copy","sub_email_domain","pay-email-domain",499,"pending");
 assert.deepEqual((await db.query("select kind from upgrade_email_outbox order by kind")).rows,[{kind:"contracted"},{kind:"invoice"}]);
 await settle(db,"evt-email-late","sub_email_domain","pay-email-domain",499,"late");
 assert.equal((await db.query("select count(*)::int n from upgrade_email_outbox")).rows[0].n,3);
 const claimed=(await db.query("select claim_upgrade_email('production') result")).rows[0].result;assert.equal(claimed.email,"a@example.invalid");
 await assert.rejects(db.query("select claim_upgrade_email('sandbox')"),/BILLING_ENVIRONMENT/);
 await db.exec("set role authenticated");await assert.rejects(db.query("select * from upgrade_email_outbox"),/permission denied/);
 }finally{await db.close();}
});
