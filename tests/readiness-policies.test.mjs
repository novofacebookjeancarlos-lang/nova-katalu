import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("prontidão local: isolamento de catálogo A/B e limites de checkout/cotação", async () => {
  const db = new PGlite();
  const a = "10000000-0000-4000-8000-000000000001";
  const b = "10000000-0000-4000-8000-000000000002";
  const shopA = "20000000-0000-4000-8000-000000000001";
  const shopB = "20000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text);
      alter table storage.objects enable row level security;
      create schema auth; create table auth.users(id uuid primary key,email text);
      create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id));
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
      grant usage on schema auth to authenticated;
    `);
    for (const file of (await readdir("supabase/migrations")).sort()) {
      await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
    }
    await db.query("insert into auth.users values ($1,'a@example.invalid'),($2,'b@example.invalid')", [a,b]);
    await db.query("insert into stores(id,owner_id,slug) values ($1,$2,'auditoria-a'),($3,$4,'auditoria-b')", [shopA,a,shopB,b]);
    await db.query("insert into categories(store_id,name) values ($1,'Categoria A'),($2,'Categoria B')", [shopA,shopB]);
    await db.query("insert into customers(store_id,name,phone) values ($1,'Cliente A','5511999999998'),($2,'Cliente B','5511999999999')", [shopA,shopB]);
    await db.query("insert into products(store_id,name,price_cents) values ($1,'Produto A',100),($2,'Produto B',200)", [shopA,shopB]);
    await db.exec("set role authenticated");
    for (const [actor, own, foreign] of [[a,shopA,shopB],[b,shopB,shopA]]) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
      for (const table of ["categories","customers","products"]) {
        assert.equal((await db.query(`select id from ${table} where store_id=$1`, [own])).rows.length, 1);
        assert.deepEqual((await db.query(`select id from ${table} where store_id=$1`, [foreign])).rows, []);
        assert.deepEqual((await db.query(`update ${table} set name='Alterado' where store_id=$1 returning id`, [foreign])).rows, []);
        assert.deepEqual((await db.query(`delete from ${table} where store_id=$1 returning id`, [foreign])).rows, []);
      }
    }
    await assert.rejects(db.query("select consume_storefront_rate_limit($1,'quote')", ["a".repeat(64)]), /permission denied/);
    await db.exec("reset role");
    const digest = "a".repeat(64);
    for (const [operation, limit] of [["quote",30],["checkout",10]]) {
      for (let attempt=0; attempt<=limit; attempt++) {
        const result=await db.query("select consume_storefront_rate_limit($1,$2) as allowed", [digest,operation]);
        assert.equal(result.rows[0].allowed, attempt<limit);
      }
    }
    await db.exec("update storefront_rate_events set created_at=now()-interval '11 minutes'");
    assert.equal((await db.query("select consume_storefront_rate_limit($1,'quote') as allowed", [digest])).rows[0].allowed,true);
  } finally {
    await db.close();
  }
});
