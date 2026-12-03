import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const migration = "20261203121000_billing_contract_identity.sql";
const a = "20000000-0000-4000-8000-000000000001";
const b = "20000000-0000-4000-8000-000000000002";
const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";

test("expansão financeira preserva dados e vincula faturas ao contrato correto", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;
      create schema auth; create table auth.users(id uuid primary key,email text);
      create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true)) $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      grant execute on function auth.jwt() to authenticated;
      insert into auth.users(id,email) values ('${owner}','a@example.invalid'),('${other}','b@example.invalid');`);
    for (const file of (await readdir("supabase/migrations")).sort()) {
      if (file >= migration) break;
      await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
    }
    await db.query("insert into stores(id,owner_id,slug) values($1,$2,'loja-a'),($3,$4,'loja-b')",[a,owner,b,other]);
    await db.query(`insert into subscriptions(store_id,provider_id,provider_environment,monthly_cents)
      values($1,'sub_a','production',500),($2,'sub_b','production',1990)`,[a,b]);
    const settle = async (event,sub,payment,amount,outcome,offset=0) =>
      (await db.query(`select apply_billing_snapshot($1,$2,$3,$4,
        (now() at time zone 'America/Sao_Paulo')::date,$5,now()+$6::int*interval '1 second') as ok`,
        [event,sub,payment,amount,outcome,offset])).rows[0].ok;
    assert.equal(await settle("evt_a","sub_a","pay_a",500,"paid"),true);
    const before=(await db.query("select store_id,provider_id,monthly_cents,paid_until,status from subscriptions order by store_id")).rows;
    await db.exec(await readFile("supabase/migrations/"+migration,"utf8"));
    assert.deepEqual((await db.query("select store_id,provider_id,monthly_cents,paid_until,status from subscriptions order by store_id")).rows,before);
    assert.equal((await db.query(`select count(*)::int n from billing_charges c join subscriptions s
      on s.id=c.entitlement_id and s.store_id=c.store_id where c.provider_payment_id='pay_a'`)).rows[0].n,1);
    assert.equal(await settle("evt_a","sub_a","pay_a",500,"paid"),true);
    assert.equal(await settle("evt_wrong","sub_b","pay_a",1990,"paid"),false);
    assert.equal(await settle("evt_wrong_amount","sub_b","pay_b",499,"paid"),false);
    assert.equal(await settle("evt_a","sub_b","pay_b",1990,"paid"),false);
    assert.equal(await settle("evt_b","sub_b","pay_b",1990,"paid"),true);
    assert.equal(await settle("evt_stale","sub_a","pay_a",500,"late",-60),true);
    assert.equal((await db.query("select status from billing_charges where provider_payment_id='pay_a'")).rows[0].status,"paid");
    assert.equal(await settle("evt_refund","sub_a","pay_a",500,"reversed",1),true);
    assert.equal((await db.query("select status from subscriptions where store_id=$1",[b])).rows[0].status,"active");
    const contract=(await db.query("select id from subscriptions where store_id=$1",[a])).rows[0].id;
    await assert.rejects(db.query("update billing_charges set entitlement_id=$1 where provider_payment_id='pay_b'",[contract]), /foreign key/);
    await assert.rejects(db.query("update subscriptions set kind='domain' where store_id=$1",[a]),/check constraint/);
    await assert.rejects(db.query("update addon_catalog set public_sale_enabled=true where kind='bulk_ai'"),/check constraint/);
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    assert.deepEqual((await db.query("select distinct store_id from billing_charges")).rows,[{store_id:a}]);
    assert.equal((await db.query("select monthly_cents from addon_catalog where kind='domain'")).rows[0].monthly_cents,499);
    assert.equal((await db.query("select count(*)::int n from addon_catalog where public_sale_enabled")).rows[0].n,0);
    await assert.rejects(db.query("update addon_catalog set monthly_cents=1"), /permission denied/);
    await assert.rejects(db.query("select apply_billing_snapshot('fake','sub_a','pay_fake',500,current_date,'paid',now())"),/permission denied/);
  } finally { await db.close(); }
});
