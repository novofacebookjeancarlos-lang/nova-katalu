import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { historicalMigrationFiles } from "./fixtures/historical-migrations.mjs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

test("Control checks membership, locks repeated failures, and scopes access to the unlocked session", async () => {
 const db=new PGlite({extensions:{pgcrypto}});
 const administrator="10000000-0000-4000-8000-000000000001";
 const merchant="10000000-0000-4000-8000-000000000002";
 const first="60000000-0000-4000-8000-000000000001";
 const second="60000000-0000-4000-8000-000000000002";
 const valid="test-fixture-only";
 try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema extensions;create extension pgcrypto schema extensions;
    create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
    create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('aal','aal1','session_id',current_setting('request.jwt.claim.session_id',true))$$;
    grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
  for(const file of await historicalMigrationFiles()){
   await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
  }
  await db.query("insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now())",[administrator,merchant]);
  await db.query("insert into auth.sessions values($1,$3),($2,$3)",[first,second,administrator]);
  await db.query("insert into platform_admins values($1)",[administrator]);
  await db.query("insert into control_private.code_config(code_hash) values(extensions.crypt($1,extensions.gen_salt('bf',4)))",[valid]);
  await db.exec("set role authenticated");
  const actor=(id)=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
  const session=(id)=>db.query("select set_config('request.jwt.claim.session_id',$1,false)",[id]);
  const unlock=async(code)=>(await db.query("select unlock_control_code($1) as allowed",[code])).rows[0].allowed;
  const hasAccess=async()=>(await db.query("select is_platform_admin() as allowed")).rows[0].allowed;
  await actor(merchant);await session(first);
  assert.equal(await unlock(valid),false);
  await actor(administrator);
  for(let attempt=0;attempt<5;attempt++)assert.equal(await unlock("invalid-fixture"),false);
  assert.equal(await unlock(valid),false);
  assert.equal(await hasAccess(),false);
  await db.exec("reset role");
  const counters=(await db.query("select outcome,total::int from control_private.operation_outcomes where operation='control_code' order by outcome")).rows;
  assert.deepEqual(counters,[{outcome:"limited",total:1},{outcome:"rejected",total:5}]);
  await db.query("update control_private.code_attempts set window_start=now()-interval '16 minutes'");
  await db.exec("set role authenticated");
  assert.equal(await unlock(valid),true);
  assert.equal(await hasAccess(),true);
  await session(second);
  assert.equal(await hasAccess(),false);
 } finally { await db.close(); }
});
