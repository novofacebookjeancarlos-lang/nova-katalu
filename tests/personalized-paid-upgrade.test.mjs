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








test("upgrade pago reutiliza assinatura, mantém histórico e muda limites só no pagamento",async()=>{
 const db=new PGlite();
 try{
  await setup(db);
  const quote={kind:"plan",price_table_version:"personalized-2026-12-03-v2",sales_mode:"catalog",max_products:150,max_photos_per_product:5,base_cents:1490,product_cents:300,photo_cents:0,rounding_cents:0,monthly_cents:1790};
  const initial=await db.query("select apply_billing_snapshot('evt_old','sub_plan_a','pay_old',500,(now() at time zone 'America/Sao_Paulo')::date,'paid',now()) ok");
  assert.equal(initial.rows[0].ok,true);
  const reserve=async(q=quote)=>(await db.query("select reserve_paid_plan_upgrade($1,$2,$3::jsonb,'sub_plan_a',(select paid_until+1 from subscriptions where store_id=$1),500) id",[a,owner,JSON.stringify(q)])).rows[0].id;
  const id=await reserve();assert.equal(await reserve(),id);
  await assert.rejects(reserve({...quote,monthly_cents:100}),/Outro upgrade/);
  assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1",[a])).rows[0].monthly_cents,500);
  assert.equal((await db.query("select confirm_paid_plan_upgrade($1,$2,'sub_plan_a',1790) ok",[a,id])).rows[0].ok,true);
  const pay=(amount,status,event)=>db.query("select apply_billing_snapshot($1,'sub_plan_a','pay_new',$2,(select effective_on from personalized_paid_upgrade_requests where id=$3),$4,now()) ok",[event,amount,id,status]);
  assert.equal((await pay(500,"paid","evt_wrong")).rows[0].ok,false);
  assert.equal((await pay(1790,"pending","evt_pending")).rows[0].ok,true);
  assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1",[a])).rows[0].monthly_cents,500);
  assert.equal((await pay(1790,"paid","evt_new")).rows[0].ok,true);
  assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1",[a])).rows[0].monthly_cents,1790);
  assert.equal((await db.query("select status from personalized_paid_upgrade_requests where id=$1",[id])).rows[0].status,"applied");
  assert.equal((await db.query("select apply_billing_snapshot('evt_old_replay','sub_plan_a','pay_old',500,(now() at time zone 'America/Sao_Paulo')::date,'paid',now()) ok")).rows[0].ok,true);
  assert.equal((await db.query("select count(*)::int n from subscriptions")).rows[0].n,2);
  await db.query("insert into platform_admins(user_id) values($1)",[other]);
  await db.query("select set_config(\'request.jwt.claim.sub\',$1,false)",[other]);
  await db.query("select set_config(\'request.jwt.claim.aal\',\'aal2\',false)");
  await db.query("update subscriptions set status=\'late\',paid_until=(now() at time zone \'America/Sao_Paulo\')::date-4 where store_id=$1",[a]);
  assert.equal((await db.query("select store_access_allowed($1) allowed",[a])).rows[0].allowed,false);
  const before=(await db.query("select count(*)::int n from billing_charges")).rows[0].n;
  await db.query("select control_set_store_courtesy($1,(now() at time zone \'America/Sao_Paulo\')::date+7,\'Cortesia de teste\')",[a]);
  assert.equal((await db.query("select store_access_allowed($1) allowed",[a])).rows[0].allowed,true);
  assert.deepEqual((await db.query("select * from personalized_private.current_limits($1)",[a])).rows,[{product_limit:150,photo_limit:5}]);
  assert.equal((await db.query("select count(*)::int n from billing_charges")).rows[0].n,before);
  await db.query("select control_store_status($1,true,\'Suspensão teste\')",[a]);
  assert.equal((await db.query("select store_access_allowed($1) allowed",[a])).rows[0].allowed,false);
  await db.query("select control_store_status($1,false,\'Reativação teste\')",[a]);
  await db.query("select control_set_store_courtesy($1,null,\'Revogar cortesia teste\')",[a]);
  assert.equal((await db.query("select store_access_allowed($1) allowed",[a])).rows[0].allowed,false);
  const reserveRefund=()=>db.query("select control_refund_reserve($1,\'pay_new\',$2,1790,\'Estorno de teste\') ok",[other,a]);
  assert.equal((await reserveRefund()).rows[0].ok,true);assert.equal((await reserveRefund()).rows[0].ok,false);
  await db.query("select control_refund_update($1,\'pay_new\',\'uncertain\')",[other]);
  assert.equal((await db.query("select control_refund_state(\'pay_new\') state")).rows[0].state,"uncertain");
 }finally{await db.close()}
});

test("upgrade de conta anterior com 71 imagens para faixa 100 preserva imagens e aplica limites após Pix",async()=>{
 const db=new PGlite();try{
  await setup(db);
  const {preparePersonalizedQuote}=await import("../src/features/platform-subscription/personalized-pricing/quote.server.ts");
  const quote=preparePersonalizedQuote({tipo:"catalogo",faixaProdutos:50,faixaFotos:100}).plan;
  assert.equal(quote.monthly_cents,3890);
  await db.query("insert into products(store_id,name,description,price_cents,photos) values($1,'Teste 71','',100,array(select 'foto-'||n from generate_series(1,71) n))",[a]);
  assert.equal((await db.query("select apply_billing_snapshot('evt_old','sub_plan_a','pay_old',500,(now() at time zone 'America/Sao_Paulo')::date,'paid',now()) ok")).rows[0].ok,true);
  const reserve=async q=>(await db.query("select reserve_paid_plan_upgrade($1,$2,$3::jsonb,'sub_plan_a',(select paid_until+1 from subscriptions where store_id=$1),500) id",[a,owner,JSON.stringify(q)])).rows[0].id;
  await assert.rejects(reserve(preparePersonalizedQuote({tipo:"catalogo",faixaProdutos:50,faixaFotos:50}).plan),/Limites inferiores ao consumo/);
  const id=await reserve(quote);
  assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1",[a])).rows[0].monthly_cents,500);
  assert.equal((await db.query("select confirm_paid_plan_upgrade($1,$2,'sub_plan_a',3890) ok",[a,id])).rows[0].ok,true);
  assert.equal((await db.query("select apply_billing_snapshot('evt_new','sub_plan_a','pay_new',3890,(select effective_on from personalized_paid_upgrade_requests where id=$1),'paid',now()) ok",[id])).rows[0].ok,true);
  assert.deepEqual((await db.query("select * from personalized_private.current_limits($1)",[a])).rows,[{product_limit:50,photo_limit:100}]);
  assert.deepEqual((await db.query("select personalized_plan_usage($1) usage",[a])).rows[0].usage,{products:1,photos:71});
  await db.query("update products set photos=array(select 'foto-'||n from generate_series(1,100) n) where store_id=$1",[a]);
  await assert.rejects(db.query("update products set photos=array(select 'foto-'||n from generate_series(1,101) n) where store_id=$1",[a]),/Limite de fotos/);
  assert.equal((await db.query("select monthly_cents from subscriptions where store_id=$1",[a])).rows[0].monthly_cents,3890);
 }finally{await db.close()}
});
