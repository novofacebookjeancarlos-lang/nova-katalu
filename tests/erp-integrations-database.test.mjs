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

test("contador: consentimento, relatório mensal único, minimização e revogação",async()=>{
 const db=new PGlite();try{
 await setup(db,false,true);
 await settle(db,"evt-erp-a","sub_plan_a","pay-erp-a",500,"paid");
 await settle(db,"evt-erp-b","sub_plan_b","pay-erp-b",500,"paid");
 await db.exec("update addon_catalog set feature_enabled=true where kind='erp_export'");
 await db.query("insert into store_addon_pilots(store_id,kind,expires_at,granted_by,reason) values($1,'erp_export',now()+interval '1 day',$2,'Teste')",[a,other]);
 await assert.rejects(db.query("select erp_accountant_consent($1,$2,'accountant@example.invalid',false,true)",[a,other]),/ERP_ACCESS/);
 await assert.rejects(db.query("select erp_accountant_consent($1,$2,'accountant@example.invalid',false,true)",[b,other]),/ERP_ACCESS/);
 await db.query("select erp_accountant_consent($1,$2,'accountant@example.invalid',false,true)",[a,owner]);
 await db.query(`insert into orders(store_id,request_id,channel,status,buyer,total_cents,items,confirmed_at,created_at,buyer_email)
 values($1,gen_random_uuid(),'whatsapp','requested','PRIVADO',1000,'[]'::jsonb,date_trunc('month',now())-interval '2 days',date_trunc('month',now())-interval '2 days','buyer@example.invalid')`,[a]);
 assert.equal((await db.query("select erp_prepare_monthly(5) n")).rows[0].n,1);
 assert.equal((await db.query("select erp_prepare_monthly(5) n")).rows[0].n,0);
 const claim=(await db.query("select erp_claim_monthly() item")).rows[0].item;
 assert.equal(claim.recipient,"accountant@example.invalid");assert.equal(claim.finance.count,1);
 assert.equal((await db.query("select erp_claim_monthly() item")).rows[0].item,null);
 const get=async()=>(await db.query("select erp_monthly_download($1,'orders') r",[claim.id])).rows[0].r;
 assert.equal((await get()).rows[0].buyer,null);assert.equal((await get()).rows[0].email,null);
 await db.query("update erp_monthly_reports set expires_at=now()-interval '1 day' where id=$1",[claim.id]);
 assert.equal(await get(),null);
 assert.equal((await db.query("select erp_monthly_cleanup() n")).rows[0].n,1);
 await db.query("select erp_accountant_consent($1,$2,'new@example.invalid',false,false)",[a,owner]);
 assert.equal(await get(),null);
 await db.exec("set role authenticated");await assert.rejects(db.query("select * from erp_monthly_reports"),/permission denied/);
 }finally{await db.close();}
});
test("Bling: state único, preview tenant, importação idempotente e SKU existente",async()=>{
 const db=new PGlite();try{
 await setup(db,false,true);
 await settle(db,"evt-bling-a","sub_plan_a","pay-bling-a",500,"paid");
 await settle(db,"evt-bling-b","sub_plan_b","pay-bling-b",500,"paid");
 await db.exec("update addon_catalog set feature_enabled=true where kind='erp_export'");
 await db.query("insert into store_addon_pilots(store_id,kind,expires_at,granted_by,reason) values($1,'erp_export',now()+interval '1 day',$2,'Teste')",[a,other]);
 const generation=(await db.query("insert into bling_connections(store_id,state) values($1,'connecting') returning generation",[a])).rows[0].generation;
 await db.query("insert into bling_oauth_states(digest,store_id,actor_id,generation,expires_at) values('fixture-state',$1,$2,$3,now()+interval '1 minute')",[a,owner,generation]);
 assert.equal((await db.query("select bling_consume_state('fixture-state') r")).rows[0].r.shop,a);
 await assert.rejects(db.query("select bling_consume_state('fixture-state')"),/BLING_STATE/);
 await db.query("update bling_connections set state='connected' where store_id=$1",[a]);
 const preview=(await db.query("insert into bling_import_previews(store_id,generation,items) values($1,$2,$3::jsonb) returning id",[a,generation,JSON.stringify([{id:"123",name:"Produto",sku:"sku-a",priceCents:1234,eligible:true},{id:"124",name:"Produto duplicado",sku:"sku-a",priceCents:500,eligible:true}])])).rows[0].id;
 const run=async(ids,shop=a,actor=owner)=>(await db.query("select bling_import_simple($1,$2,$3,$4) r",[shop,actor,preview,ids])).rows[0].r;
 assert.equal((await run(["123"]))[0].status,"imported_draft");
 assert.equal((await run(["123"]))[0].status,"already_linked");
 assert.equal((await run(["124"]))[0].status,"sku_match_review");
 const products=(await db.query("select p.visible,p.price_cents,v.stock from products p join variants v on v.product_id=p.id and v.store_id=p.store_id where p.store_id=$1",[a])).rows;
 assert.deepEqual(products,[{visible:false,price_cents:1234,stock:0}]);
 await assert.rejects(run(["123"],b,other),/ERP_ACCESS/);
 await assert.rejects(run(["123"],a,other),/ERP_ACCESS/);

 const link=(await db.query("select product_id,variant_id from bling_product_links where store_id=$1",[a])).rows[0];
 await db.query("insert into bling_sync_settings(store_id,generation,order_contact_id) values($1,$2,'42')",[a,generation]);
 assert.equal((await db.query("select store_id from bling_claim_sync()")).rows.length,1);
 assert.equal((await db.query("select store_id from bling_claim_sync()")).rows.length,0);
 const snapshot=async(shop,active,stock,observed)=>(await db.query(
  "select bling_apply_product_snapshot($1,$2,'123','Caneta',750,$3,$4,$5,now()) applied",[shop,generation,active,stock,observed])).rows[0].applied;
 assert.equal(await snapshot(b,true,9,0),false);
 assert.equal(await snapshot(a,true,9,0),true);
 assert.deepEqual((await db.query("select p.visible,p.price_cents,v.stock from products p join variants v on v.product_id=p.id and v.store_id=p.store_id where p.store_id=$1",[a])).rows,[{visible:false,price_cents:750,stock:9}]);
 const created=(await db.query(`insert into orders(store_id,request_id,channel,status,buyer,total_cents,items)
  values($1,gen_random_uuid(),'whatsapp','requested','Fixture',750,$2::jsonb) returning id`,
  [a,JSON.stringify([{variant:link.variant_id,name:"Caneta",quantity:1,price_cents:750}])])).rows[0].id;
 assert.equal((await db.query("select order_id from bling_order_exports")).rows.length,0);
 await db.query("update orders set confirmed_at=now() where id=$1",[created]);
 await db.query("update orders set confirmed_at=confirmed_at where id=$1",[created]);
 assert.deepEqual((await db.query("select order_id,state from bling_order_exports")).rows,[{order_id:created,state:"pending"}]);
 await db.query("update variants set stock=8 where id=$1",[link.variant_id]);
 await snapshot(a,true,10,8);
 assert.equal((await db.query("select stock from variants where id=$1",[link.variant_id])).rows[0].stock,8);
 await db.query("update products set visible=true where id=$1",[link.product_id]);
 await snapshot(a,false,null,8);
 assert.equal((await db.query("select visible from products where id=$1",[link.product_id])).rows[0].visible,false);
 assert.equal((await db.query("select stock from variants where id=$1",[link.variant_id])).rows[0].stock,0);
 assert.deepEqual((await db.query("select delta,balance from stock_adjustments where variant_id=$1 order by balance desc",[link.variant_id])).rows,[{delta:9,balance:9},{delta:-8,balance:0}]);
 const nextGeneration=(await db.query("update bling_connections set generation=gen_random_uuid() where store_id=$1 returning generation",[a])).rows[0].generation;
 await assert.rejects(run(["123"]),/BLING_PREVIEW/);
 const nextPreview=(await db.query("insert into bling_import_previews(store_id,generation,items) values($1,$2,$3::jsonb) returning id",
  [a,nextGeneration,JSON.stringify([{id:"123",name:"Caneta",sku:"sku-a",priceCents:750,eligible:true}])])).rows[0].id;
 assert.equal((await db.query("select bling_link_preview_skus($1,$2,$3,$4) linked",[a,owner,nextPreview,["123"]])).rows[0].linked,1);
 assert.equal((await db.query("select bling_link_preview_skus($1,$2,$3,$4) linked",[a,owner,nextPreview,["123"]])).rows[0].linked,0);
 assert.equal((await db.query("select count(*)::int n from products where store_id=$1",[a])).rows[0].n,1);
 await db.exec("set role authenticated");await assert.rejects(db.query("select * from bling_connections"),/permission denied/);
 }finally{await db.close();}
});
