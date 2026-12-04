import { test } from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {historicalMigrationFiles} from "./fixtures/historical-migrations.mjs";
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

test("reserva integral de lote, devolução parcial, idempotência e proteção de edição",async()=>{
 const db=new PGlite();
 try{
 await setup(db);
 await settle(db,"evt_base_a","sub_plan_a","pay_base_a",500,"paid");
 await settle(db,"evt_base_b","sub_plan_b","pay_base_b",500,"paid");
 await db.exec("update addon_catalog set feature_enabled=true where kind='bulk_ai';update ai_config set enabled=true,metered_enabled=true,paid_enabled=true,pilot_only=false,weekly_credits=0");
 await db.query("insert into store_addon_pilots(store_id,kind,expires_at,granted_by,reason) values($1,'bulk_ai',now()+interval '1 day',$2,'Teste')",[a,other]);
 const p1="30000000-0000-4000-8000-000000000001",p2="30000000-0000-4000-8000-000000000002",p3="30000000-0000-4000-8000-000000000003",batch="40000000-0000-4000-8000-000000000001";
 await db.query("insert into products(id,store_id,name,description,price_cents) values($1,$4,'Um','Original',1000),($2,$4,'Dois','Original',1000),($3,$5,'Outra loja','Original',1000)",[p1,p2,p3,a,b]);
 const quote=async()=>(await db.query("select ai_bulk_quote($1,$2,'description',2) result",[a,owner])).rows[0].result;
 const balance=async()=>(await db.query("select balance_cents*10+credit_remainder as n from ai_wallets where store_id=$1",[a])).rows[0].n;
 await db.query('update ai_trial_grants set remaining_units=0 where owner_id=$1',[owner]); // paid-only fixture
 const q=await quote();
 assert.equal(q.affordable,false);
 const reserve=(ids=[p1,p2],cap=q.capEach)=>db.query("select ai_bulk_reserve($1,$2,$3,'description','Melhore',$4,$5,$6)",[a,owner,batch,ids,cap,q.version]);
 await assert.rejects(reserve(),/AI_CREDITS/);
 assert.equal((await db.query("select count(*)::int n from ai_bulk_items")).rows[0].n,0);
 await db.query("update ai_wallets set balance_cents=10000 where store_id=$1",[a]);
 const initial=Number(await balance());
 await assert.rejects(reserve([p1,p3]),/AI_TARGET/);
 assert.equal(Number(await balance()),initial);
 await assert.rejects(reserve([p1,p2],q.capEach+1),/AI_QUOTE_CHANGED/);
 await reserve();await reserve();
 assert.equal(Number(await balance()),initial-q.total);
 const claim=async()=>(await db.query("select ai_bulk_claim($1,$2,$3) result",[a,owner,batch])).rows[0].result;
 const first=await claim();await assert.rejects(claim(),/AI_BUSY/);
 const usage={input_tokens:1000,output_tokens:100,input_tokens_details:{cached_tokens:0}};
 await db.query("select ai_bulk_finish($1,$2,true,'Nova descrição',null,'gpt-6-luna',$3::jsonb)",[a,first.id,JSON.stringify(usage)]);
 await db.query("select ai_bulk_finish($1,$2,true,'Outra',null,'gpt-6-luna',$3::jsonb)",[a,first.id,JSON.stringify(usage)]);
 const second=await claim();
 await db.query("select ai_bulk_finish($1,$2,false,null,null,null,'{}')",[a,second.id]);
 const cost=(await db.query("select paid_credits from ai_turns where id=$1",[first.id])).rows[0].paid_credits;
 assert.ok(cost>0);assert.equal(Number(await balance()),initial-cost);
 await db.query("update products set description='Alteração humana' where id=$1",[first.product_id]);
 await assert.rejects(db.query("select ai_bulk_apply($1,$2,$3)",[a,owner,first.id]),/AI_STALE/);
 await db.query("update products set description='Original' where id=$1",[first.product_id]);
 await db.query("select ai_bulk_apply($1,$2,$3)",[a,owner,first.id]);
 await db.query("select ai_bulk_apply($1,$2,$3)",[a,owner,first.id]);
 assert.equal((await db.query("select description from products where id=$1",[first.product_id])).rows[0].description,"Nova descrição");
 await assert.rejects(db.query("select ai_bulk_quote($1,$2,'description',1)",[b,other]),/AI_ACCESS/);
 await db.exec("set role authenticated");await assert.rejects(db.query("select * from ai_bulk_items"),/permission denied/);await db.exec("reset role");
 }finally{await db.close();}
});
