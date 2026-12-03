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



test("limites transacionais, deduplicação de fotos e preservação de clientes antigos",async()=>{
  const db=new PGlite();
  try {
    await setup(db);
    await db.exec(await readFile("docs/personalized-plans-schema.proposed.sql","utf8"));
    await db.exec(await readFile("docs/personalized-usage.proposed.sql","utf8"));
    const contract=(await db.query("select id from subscriptions where store_id=$1 and kind='plan'",[a])).rows[0].id;
    const terms=(await db.query(`insert into personalized_contract_terms(contract_id,store_id,kind,revision,price_table_version,effective_from,sales_mode,max_products,max_photos_per_product,base_cents,monthly_cents)
      values($1,$2,'plan',1,'fixture',current_date,'catalog',2,2,1490,1490) returning id`,[contract,a])).rows[0].id;
    await db.query("update subscriptions set status='active',paid_until=current_date+30 where id=$1",[contract]);
    await db.query("insert into personalized_contract_state(contract_id,store_id,active_terms_id) values($1,$2,$3)",[contract,a,terms]);
    const create=async(shop,name,photos=[]) => (await db.query("insert into products(store_id,name,description,price_cents,photos) values($1,$2,'',100,$3::text[]) returning id",[shop,name,photos])).rows[0].id;
    const first=await create(a,"Primeiro",["foto-a"]);
    await db.query("select personalized_private.initialize_catalog_usage($1)",[a]);
    await db.query("insert into variants(store_id,product_id,label,stock,photo) values($1,$2,'Azul',1,'foto-a')",[a,first]);
    assert.equal((await db.query("select photo_count from personalized_product_photo_usage where product_id=$1",[first])).rows[0].photo_count,1);
    await db.query("update variants set photo='foto-b' where product_id=$1",[first]);
    assert.equal((await db.query("select photo_count from personalized_product_photo_usage where product_id=$1",[first])).rows[0].photo_count,2);
    await assert.rejects(db.query("update products set photos=array['foto-a','foto-c'] where id=$1",[first]),/Limite de fotos/);
    await db.exec("begin");
    await db.query("update products set photos=array['foto-c','foto-d'] where id=$1",[first]);
    await db.query("update variants set photo='foto-c' where product_id=$1",[first]);
    await db.exec("commit");
    const second=await create(a,"Segundo");
    await assert.rejects(create(a,"Terceiro"),/Limite de produtos/);
    assert.equal((await db.query("select product_count from personalized_usage_counters where store_id=$1",[a])).rows[0].product_count,2);
    await create(b,"Antigo",["a","b","c"]);
    assert.equal((await db.query("select count(*)::int n from personalized_usage_counters where store_id=$1",[b])).rows[0].n,0);
    await db.query("update subscriptions set status='suspended' where id=$1",[contract]);
    await assert.rejects(db.query("update products set name='Bloqueado' where id=$1",[first]),/sem cobertura/);
    await db.query("delete from products where id=$1",[second]);
    assert.equal((await db.query("select product_count from personalized_usage_counters where store_id=$1",[a])).rows[0].product_count,1);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);
    await assert.rejects(db.query("select personalized_private.initialize_catalog_usage($1)",[b]),/permission denied/);
    await db.exec("reset role");
  }finally{await db.close()}
});
