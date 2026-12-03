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
  for (const file of (await readdir("supabase/migrations")).filter(x=>x.endsWith(".sql")).sort())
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



async function fixture(db){
  await setup(db);
  await db.exec(await readFile("docs/personalized-plans-schema.proposed.sql","utf8"));
  await db.exec(await readFile("docs/personalized-usage-limits.proposed.sql","utf8"));
  const contract=(await db.query("select id from subscriptions where store_id=$1 and kind='plan'",[a])).rows[0].id;
  await db.query("update subscriptions set monthly_cents=1490 where id=$1",[contract]);
  const terms=(await db.query(`insert into personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,max_products,max_photos_per_product,base_cents,monthly_cents)
    values($1,$2,'plan',1,'fixture',current_date,'catalog',2,2,1490,1490) returning id`,[contract,a])).rows[0].id;
  await db.query("insert into personalized_contract_state(contract_id,store_id,active_terms_id) values($1,$2,$3)",[contract,a,terms]);
  await assert.rejects(db.query("select enable_personalized_usage_pilot($1)",[a]),/pago indisponível/);
  const result=await db.query("select apply_billing_snapshot('evt_fixture','sub_plan_a','pay_fixture',1490,(now() at time zone 'America/Sao_Paulo')::date,'paid',now()) as ok");
  assert.equal(result.rows[0].ok,true);
  await db.query("update billing_charges set personalized_terms_id=$1 where provider_payment_id='pay_fixture'",[terms]);
}
const insertProduct=async(db,shop,photos=[]) => (await db.query("insert into products(store_id,name,description,price_cents,photos) values($1,'Produto','',100,$2) returning id",[shop,photos])).rows[0].id;
const count=async(db,shop)=>(await db.query("select product_count from personalized_usage_counters where store_id=$1",[shop])).rows[0]?.product_count;

test("piloto exige pagamento confirmado, backfill e preserva lojas fora do piloto",async()=>{
  const db=new PGlite();
  try {
    await fixture(db);
    const existing=await insertProduct(db,a,["a"]);
    await db.query("select enable_personalized_usage_pilot($1)",[a]);
    assert.equal(await count(db,a),1);
    const second=await insertProduct(db,a,["b"]);
    assert.equal(await count(db,a),2);
    await assert.rejects(insertProduct(db,a),/Limite de produtos atingido/);
    assert.equal(await count(db,a),2);
    await db.query("delete from products where id=$1",[second]);
    assert.equal(await count(db,a),1);
    await insertProduct(db,a);
    for(let i=0;i<3;i++)await insertProduct(db,b,["1","2","3"]);
    assert.equal(await count(db,b),undefined);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
    assert.deepEqual((await db.query("select * from personalized_usage_counters")).rows,[]);
    await assert.rejects(db.query("select enable_personalized_usage_pilot($1)",[b]),/permission denied/);
    await db.exec("reset role; set role service_role");
    await assert.rejects(db.query("update personalized_usage_counters set product_count=0 where store_id=$1",[a]),/permission denied/);
    await db.exec("reset role");
    await db.query("select disable_personalized_usage_pilot($1)",[a]);
    await insertProduct(db,a);
    await assert.rejects(db.query("select enable_personalized_usage_pilot($1)",[a]),/acima da franquia/);
    await db.query("delete from products where id=$1",[existing]);
    await db.query("select enable_personalized_usage_pilot($1)",[a]);
    assert.equal(await count(db,a),2);
  }finally{await db.close()}
});
test("fotos de variantes são deduplicadas e uma troca na mesma transação é permitida",async()=>{
  const db=new PGlite();
  try {
    await fixture(db);
    const product=await insertProduct(db,a,["a","b"]);
    await db.query("select enable_personalized_usage_pilot($1)",[a]);
    const addVariant=async(photo)=>(await db.query("insert into variants(store_id,product_id,label,stock,price_cents,photo) values($1,$2,'P',1,100,$3) returning id",[a,product,photo])).rows[0].id;
    const variant=await addVariant("a");
    await assert.rejects(addVariant("c"),/Limite de fotos por produto atingido/);
    await db.exec("begin");
    await db.query("update products set photos=array['b','c'] where id=$1",[product]);
    await db.query("update variants set photo='c' where id=$1",[variant]);
    await db.exec("commit");
    assert.equal((await db.query("select photo_count from personalized_product_photo_usage where product_id=$1",[product])).rows[0].photo_count,2);
    await assert.rejects(db.query("update products set photos=array['a','b','c'] where id=$1",[product]),/Limite de fotos por produto atingido/);
    assert.deepEqual((await db.query("select photos from products where id=$1",[product])).rows[0].photos,["b","c"]);
    await db.query("delete from products where id=$1",[product]);
    assert.equal(await count(db,a),0);
    assert.equal((await db.query("select count(*)::int n from personalized_product_photo_usage where product_id=$1",[product])).rows[0].n,0);
  }finally{await db.close()}
});
test("importação em lote acima do limite é revertida integralmente",async()=>{
  const db=new PGlite();
  try {
    await fixture(db);
    await insertProduct(db,a);
    await db.query("select enable_personalized_usage_pilot($1)",[a]);
    await assert.rejects(db.query("insert into products(store_id,name,price_cents,photos) values($1,'Importado A',100,array[]::text[]),($1,'Importado B',100,array[]::text[])",[a]),/Limite de produtos atingido/);
    assert.equal(await count(db,a),1);
    assert.equal((await db.query("select count(*)::int n from products where store_id=$1",[a])).rows[0].n,1);
  }finally{await db.close()}
});
