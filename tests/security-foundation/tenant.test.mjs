import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { historicalMigrationFiles } from "../fixtures/historical-migrations.mjs";
import { PGlite } from "@electric-sql/pglite";

test("EVA: isolamento negativo de dois tenants e acesso Control em PGlite", async () => {
  const db = new PGlite();
  const owner = "10000000-0000-4000-8000-000000000001";
  const other = "10000000-0000-4000-8000-000000000002";
  const shop = "20000000-0000-4000-8000-000000000001";
  const second = "20000000-0000-4000-8000-000000000002";
  const product = "30000000-0000-4000-8000-000000000001";
  const variant = "40000000-0000-4000-8000-000000000001";
  const request = "50000000-0000-4000-8000-000000000001";
  const date = new Date().toISOString().slice(0, 10);
  const observation = new Date().toISOString();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true),'session_id',current_setting('request.jwt.claim.session_id',true)) $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    grant execute on function auth.jwt() to authenticated;
    insert into auth.users(id,email) values ('${owner}','owner@example.invalid'),('${other}','other@example.invalid');`);
  for (const file of await historicalMigrationFiles()) await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
  try {
    const viewer = '10000000-0000-4000-8000-000000000003';
    const admin = '10000000-0000-4000-8000-000000000004';
    const session = '60000000-0000-4000-8000-000000000001';
    const adminSession = '60000000-0000-4000-8000-000000000002';
    await db.exec(`insert into auth.users(id,email) values ('${viewer}','viewer@example.invalid'),('${admin}','admin@example.invalid');
      insert into auth.sessions values ('${session}','${owner}'),('${adminSession}','${admin}');
      insert into stores(id,owner_id,slug,draft,onboarding_step) values
        ('${shop}','${owner}','eva-a','{"name":"Loja A","layout":"editorial"}',6),('${second}','${other}','eva-b','{}',1);
      insert into subscriptions(store_id,provider_id,provider_environment) values ('${shop}','sub_eva_fixture','production');
      insert into products(id,store_id,name,price_cents,visible) values ('${product}','${shop}','Produto A',3000,true);
      insert into store_members(store_id,user_id,role) values ('${shop}','${viewer}','viewer');
      insert into platform_admins(user_id) values ('${admin}');`);
    await db.query(`insert into billing_charges(provider_payment_id,store_id,amount_cents,due_on,status,observed_at,entitlement_id)
      select 'pay_eva_fixture',store_id,monthly_cents,current_date,'pending',now(),id from subscriptions where store_id=$1 and kind='plan'`,[shop]);
    const role = async (user='',aal='aal1',sid='') => {
      await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.aal',$2,false),set_config('request.jwt.claim.session_id',$3,false)",[user,aal,sid]);
    };
    const blocked = async (sql,params=[]) => {
      try { assert.equal((await db.query(sql,params)).rows.length,0,'unexpected access'); }
      catch (e) { if (e.code !== '42501' && !/permission denied|insufficient privilege/i.test(e.message)) throw e; }
    };
    await db.exec('set role anon');
    await blocked('select id from products where id=$1',[product]);
    await blocked('select provider_payment_id from billing_charges where store_id=$1',[shop]);
    await role(owner,'aal1',session);
    assert.equal((await db.query('select id from products where id=$1',[product])).rows.length,1);
    assert.equal((await db.query('select provider_payment_id from billing_charges where store_id=$1',[shop])).rows.length,1);
    await role(other);
    await blocked('select id from products where id=$1',[product]);
    await blocked("update products set name='Invasao' where id=$1 returning id",[product]);
    await blocked('select provider_payment_id from billing_charges where store_id=$1',[shop]);
    await blocked("update billing_charges set status='paid' where store_id=$1 returning provider_payment_id",[shop]);
    await assert.rejects(db.query('select control_metrics()'),/privilege|permission/i);
    await role(viewer);
    assert.equal((await db.query("select has_store_role($1,array['viewer']) as ok",[shop])).rows[0].ok,true);
    assert.equal((await db.query("select has_store_role($1,array['owner','manager']) as ok",[shop])).rows[0].ok,false);
    await blocked("update products set name='Viewer' where id=$1 returning id",[product]);
    await blocked('select provider_payment_id from billing_charges where store_id=$1',[shop]);
    await role(admin,'aal1',adminSession);
    assert.equal((await db.query('select is_platform_admin() as ok')).rows[0].ok,false);
    await assert.rejects(db.query('select control_metrics()'),/privilege|permission/i);
    await role(admin,'aal2',adminSession);
    assert.equal((await db.query('select is_platform_admin() as ok')).rows[0].ok,true);
    assert.equal((await db.query('select control_metrics()')).rows.length,1);
    await db.query("select control_account_security($1,'suspend','Suspensão fixture EVA')",[owner]);
    await role(owner,'aal1',session);
    assert.equal((await db.query('select control_account_allowed() as ok')).rows[0].ok,false);
    await blocked('select id from products where id=$1',[product]);
    await role(admin,'aal2',adminSession);
    await db.query("select control_account_security($1,'reactivate','Reativação fixture EVA')",[owner]);
    await role(owner,'aal1',session);
    assert.equal((await db.query('select control_account_allowed() as ok')).rows[0].ok,false);
    await blocked('select id from products where id=$1',[product]);
    await db.exec('reset role');
    assert.equal((await db.query('select name from products where id=$1',[product])).rows[0].name,'Produto A');
    assert.equal((await db.query("select status from billing_charges where provider_payment_id='pay_eva_fixture'")).rows[0].status,'pending');
  } finally { await db.close(); }
});
