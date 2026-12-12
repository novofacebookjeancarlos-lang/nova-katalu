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

const today = "(now() at time zone 'America/Sao_Paulo')::date";
async function settle(db,event,sub,payment,amount,status,due=today) {
  // due é somente uma expressão SQL constante da fixture, nunca entrada externa.
  const result=await db.query(`select apply_billing_snapshot($1,$2,$3,$4,${due},$5,now()) as ok`,[event,sub,payment,amount,status]);
  return result.rows[0].ok;
}
const allowed=async (db,shop,kind="domain")=>(await db.query("select upgrade_entitlement_allowed($1,$2) as allowed",[shop,kind])).rows[0].allowed;
const reserve=async (db,shop,kind="domain")=>(await db.query("select reserve_upgrade_contract($1,$2) as id",[shop,kind])).rows[0].id;
const baseAccess=async (db,shop)=>(await db.query("select store_access_allowed($1) as allowed",[shop])).rows[0].allowed;

test("domínio único por loja, isolamento e projeção financeira",async()=>{
 const db=new PGlite();
 try{
  await setup(db);
  await settle(db,"evt_base_a","sub_plan_a","pay_base_a",500,"paid");
  await settle(db,"evt_base_b","sub_plan_b","pay_base_b",500,"paid");
  await assert.rejects(db.query("select reserve_custom_domain($1,'www.exemplo.com.br')",[a]),/indisponível/);
  await db.exec("update addon_catalog set feature_enabled=true where kind='domain'");
  await db.query("insert into store_addon_pilots(store_id,kind,expires_at,granted_by,reason) values($1,'domain',now()+interval '1 day',$3,'Teste'),($2,'domain',now()+interval '1 day',$3,'Teste')",[a,b,other]);
  const reserveHost=(shop,host)=>db.query("select reserve_custom_domain($1,$2)",[shop,host]);
  await reserveHost(a,"www.exemplo.com.br");await reserveHost(a,"www.exemplo.com.br");
  await assert.rejects(reserveHost(b,"www.exemplo.com.br"),/unique/i);
  await assert.rejects(reserveHost(a,"www.outro.com.br"),/reservado/i);
  await reserveHost(b,"www.segundo.com.br");
  const snapshot=async shop=>(await db.query("select custom_domain_route_snapshot($1) as result",[shop])).rows[0].result;
  assert.equal((await snapshot(a)).active,false);
  await db.query("update stores set published='{}'::jsonb where id=$1",[a]);
  await db.query("update store_custom_domains set cloudflare_id='fixture-a',hostname_status='active',ssl_status='active',dns_ready=true,dns_checked_at=now() where store_id=$1",[a]);
  const active=await snapshot(a);assert.equal(active.active,true);assert.equal(active.slug,"loja-a");assert.equal(active.storeId,a);assert.equal(active.host,"www.exemplo.com.br");
  assert.equal((await snapshot(b)).active,false);
  await db.query("update store_custom_domains set dns_checked_at=now()-interval '25 hours' where store_id=$1",[a]);
  assert.equal((await snapshot(a)).active,false);
  await db.query("update store_custom_domains set dns_checked_at=now() where store_id=$1",[a]);
  await db.query("update stores set suspended_at=now() where id=$1",[a]);
  assert.equal((await snapshot(a)).active,false);
  await db.query("update stores set suspended_at=null where id=$1",[a]);
  await db.query("delete from store_addon_pilots where store_id=$1 and kind='domain'",[a]);
  assert.equal((await snapshot(a)).active,false);
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
  await assert.rejects(db.query("select * from store_custom_domains"),/permission denied/);
  await assert.rejects(reserveHost(b,"www.terceiro.com.br"),/permission denied/);
 }finally{await db.close();}
});
