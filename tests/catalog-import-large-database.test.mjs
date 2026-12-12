import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { historicalMigrationFiles } from "./fixtures/historical-migrations.mjs";
import { PGlite } from "@electric-sql/pglite";

test("importa 41 fotos e 44 variações, preserva isolamento e idempotência", async () => {
 const db = new PGlite();
 const owner="10000000-0000-4000-8000-000000000001", other="10000000-0000-4000-8000-000000000002";
 const shop="20000000-0000-4000-8000-000000000001", second="20000000-0000-4000-8000-000000000002";
 try {
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;
 create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true)) $$;
 grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
 grant execute on function auth.jwt() to authenticated;
 insert into auth.users(id,email) values ('${owner}','owner@example.invalid'),('${other}','other@example.invalid');`);
 for(const file of await historicalMigrationFiles()) await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
 await db.exec(`insert into stores(id,owner_id,slug) values ('${shop}','${owner}','teste-a'),('${second}','${other}','teste-b');
 set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false);`);
 const photos=Array.from({length:41},(_,i)=>"https://example.invalid/api/media?key=vitrina-media%2F"+shop+"%2Fproduct%2F"+String(i).padStart(8,"0")+"-0000-4000-8000-000000000000.webp");
 const variants=Array.from({length:44},(_,i)=>({label:"Variação "+i,stock:1000,price_cents:15990,photo:photos[i%41],attributes:{Cor:"Cor "+i},sku:"SKU-"+i}));
 const products=[{name:"Produto teste",category:"Biquínis",description:"Teste",price_cents:29998,sale_price_cents:15990,photos,variants,visible:true}];
 const args=[shop,"a".repeat(64),["Biquínis"],JSON.stringify(products),JSON.stringify([{name:"Biquínis",photo:photos[0]}])];
 const run=()=>db.query("select import_catalog_backup_with_category_images($1,$2,$3,$4,$5) as imported",args);
 assert.equal((await run()).rows[0].imported,true);
 assert.equal((await run()).rows[0].imported,false);
 assert.deepEqual((await db.query("select cardinality(photos) as n,sale_price_cents from products")).rows,[{n:41,sale_price_cents:15990}]);
 assert.deepEqual((await db.query("select count(*)::int as n,sum(stock)::int as stock from variants")).rows,[{n:44,stock:44000}]);
 assert.equal((await db.query("select photo from categories")).rows[0].photo,photos[0]);
 await db.exec(`select set_config('request.jwt.claim.sub','${other}',false)`);
 await assert.rejects(run(),/indisponível/);
 assert.equal((await db.query("select id from products")).rows.length,0);
 } finally { await db.close(); }
});
