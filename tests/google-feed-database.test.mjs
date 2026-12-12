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

test("Google feed: isolamento, snapshot, revisão, checkout, revogação e domínio verificado",async()=>{
 const db=new PGlite();
 try{
 await setup(db);
 await settle(db,"evt_base_a","sub_plan_a","pay_base_a",500,"paid");
 await settle(db,"evt_base_b","sub_plan_b","pay_base_b",500,"paid");
 await db.exec("update addon_catalog set feature_enabled=true where kind='google_feed'");
 await db.query("insert into store_addon_pilots(store_id,kind,expires_at,granted_by,reason) values($1,'google_feed',now()+interval '1 day',$2,'Teste')",[a,other]);
 await db.query("insert into google_feed_settings(store_id,enabled,verified_host) values($1,true,'loja-a.kataluu.com.br'),($2,true,'loja-b.kataluu.com.br')",[a,b]);
 const access=async shop=>(await db.query("select google_feed_access($1) result",[shop])).rows[0].result;
 assert.equal((await access(a)).allowed,false);
 await db.query("update stores set published='{}'::jsonb,sales_mode='storefront' where id=$1",[a]);
 await db.query("update stores set published='{}'::jsonb where id=$1",[b]);
 await db.query("update stores set google_site_verification='tag-Loja_A' where id=$1",[a]);
 await assert.rejects(db.query("update stores set google_site_verification='<script>' where id=$1",[a]),/check constraint/);
 await db.exec("set role anon");
 const publicTag=async slug=>(await db.query("select public_catalog($1)->>'google_site_verification' as token",[slug])).rows[0].token;
 assert.equal(await publicTag("loja-a"),"tag-Loja_A");
 assert.equal(await publicTag("loja-b"),null);
 await assert.rejects(db.query("update stores set google_site_verification='outra' where id=$1",[a]),/permission denied/);
 await db.exec("reset role");
 await db.exec("update storefront_checkout_runtime set enabled=true");
 await db.query("insert into commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,expires_at) values($1,'mercadopago','fixture','fixture',now()+interval '1 day')",[a]);
 const p="30000000-0000-4000-8000-000000000001",v="30000000-0000-4000-8000-000000000002",p2="30000000-0000-4000-8000-000000000003";
 await db.query("insert into products(id,store_id,name,description,price_cents,visible) values($1,$3,'Produto A','Descrição pública',12345,true),($2,$4,'Outra loja','Não exportar',500,true)",[p,p2,a,b]);
 await db.query("insert into variants(id,store_id,product_id,label,stock) values($1,$2,$3,'Padrão',2)",[v,a,p]);
 await db.query("insert into google_feed_variant_meta(store_id,variant_id,brand,mpn) values($1,$2,'Marca','ref')",[a,v]);
 const src=async shop=>(await db.query("select google_feed_source($1) result",[shop])).rows[0].result;
 const first=await src(a);assert.equal(first.products.length,1);assert.equal(first.products[0].id,p);assert.equal(first.products[0].variants[0].meta.brand,"Marca");
 assert.equal(first.products[0].variants[0].stock,2);assert.ok(!JSON.stringify(first).includes("Não exportar"));
 const rev=Number(first.access.revision);
 await db.query("update variants set stock=0 where id=$1",[v]);assert.ok(Number((await access(a)).revision)>rev);assert.equal((await src(a)).products[0].variants[0].stock,0);
 await assert.rejects(src(b),/FEED_ACCESS/);
 await db.query("update google_feed_settings set verified_host='www.outro.com.br' where store_id=$1",[a]);await assert.rejects(src(a),/FEED_HOST/);
 await db.query("update google_feed_settings set verified_host='loja-a.kataluu.com.br' where store_id=$1",[a]);
 await db.query("update stores set suspended_at=now() where id=$1",[a]);assert.equal((await access(a)).allowed,false);
 await db.query("update stores set suspended_at=null where id=$1",[a]);
 await db.query("update google_feed_settings set enabled=false where store_id=$1",[a]);assert.equal((await access(a)).allowed,false);
 await db.exec("set role authenticated");await assert.rejects(db.query("select google_feed_source($1)",[a]),/permission denied/);await assert.rejects(db.query("select * from google_feed_settings"),/permission denied/);await db.exec("reset role");
 }finally{await db.close();}
});
