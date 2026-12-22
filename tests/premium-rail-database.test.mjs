import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";

test("migration: canonical writer, isolated gallery metadata, import rollback and service role compatibility (PGlite fixture)",async()=>{
 const db=new PGlite();
 const shop="11111111-1111-4111-8111-111111111111",actor="22222222-2222-4222-8222-222222222222";
 try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema commercial_private; create schema personalized_private; create schema auth;
 create function auth.uid() returns uuid language sql stable as 'select ''${actor}''::uuid';
 create function public.owns_store(uuid) returns boolean language sql as 'select $1=''${shop}''::uuid';
 create function commercial_private.owner_verified(uuid,uuid) returns boolean language sql as 'select public.owns_store($1) and $2=auth.uid()';
 create table public.products(id uuid primary key,store_id uuid not null,photos text[],price integer,cost integer,measures jsonb,options jsonb,visible boolean default true);
 create table public.categories(id uuid default gen_random_uuid(),store_id uuid,name text,unique(store_id,name));
 create table public.catalog_imports(store_id uuid,digest text,unique(store_id,digest));
 create function public.save_catalog_product_with_subcategory(shop uuid, product uuid, category uuid, subcategory uuid, product_name text, product_description text, product_price integer, photo_urls text[], options jsonb, product_sku text, product_barcode text, promotional_price integer, product_cost integer, measures jsonb, featured_launch boolean)
 returns void language sql security definer as 'insert into public.products(id,store_id,photos,price,cost,measures,options) values ($2,$1,$8,$7,$13,$14,$9) on conflict(id) do update set photos=excluded.photos, price=excluded.price, cost=excluded.cost, measures=excluded.measures,options=excluded.options';
 create function public.commercial_set_product_visibility(shop uuid,actor uuid,product_ids uuid[],make_visible boolean)
 returns integer language sql security definer as 'with changed as (update public.products set visible=$4 where store_id=$1 and id=any($3) returning 1) select count(*)::integer from changed';
 grant usage on schema commercial_private to service_role;
 grant select,insert,update on public.products to service_role;
 `);
 await db.exec(await readFile(new URL("../supabase/migrations/20261222130000_premium_catalog_rail_views.sql",import.meta.url),"utf8"));
 // Simulate the existing outer SECURITY DEFINER import adapter; no direct merchant table DML.
 await db.exec(`revoke all on function public.import_catalog_backup(uuid,text,text[],jsonb) from public;
 create function public.fixture_import(uuid,text,text[],jsonb) returns boolean language sql security definer set search_path='' as 'select public.import_catalog_backup($1,$2,$3,$4)';
 grant execute on function public.fixture_import(uuid,text,text[],jsonb) to authenticated;
 set role authenticated;`);
 const photo=["front","back","side"],view={front:"front",back:"back",side:"side",hanger:true};
 const data={name:"Blusa",price_cents:12990,cost_cents:4000,photos:photo,rail_views:[view],shipping:{weight_kg:.4,height_cm:5,width_cm:20,length_cm:30},variants:[{label:"P",stock:7}],visible:false};
 const invoke=(digest,product)=>db.query("select public.fixture_import($1,$2,array[]::text[],$3::jsonb) as ok",[shop,digest,JSON.stringify([product])]);
 assert.equal((await invoke("receipt",data)).rows[0].ok,true);
 assert.equal((await invoke("receipt",data)).rows[0].ok,false);
 await assert.rejects(invoke("bad",{...data,rail_views:[{...view,back:"foreign"}]}),/RAIL_VIEWS_INVALID/);
 await assert.rejects(db.query("update public.products set rail_views='[]'"),/permission denied/);
 await db.exec("reset role");
 const items=(await db.query("select * from public.products")).rows;
 assert.equal(items.length,1);assert.equal(items[0].price,12990);assert.equal(items[0].cost,4000);assert.equal(items[0].visible,false);
 assert.deepEqual(items[0].rail_views,[view]);assert.deepEqual(items[0].measures,data.shipping);assert.equal(items[0].options[0].stock,7);
 assert.equal((await db.query("select count(*)::integer as n from public.catalog_imports")).rows[0].n,1);
 const projected=(await db.query("select commercial_private.project_rail_views($1::jsonb,array['front','back']) as views",[JSON.stringify([view])])).rows[0].views;
 assert.deepEqual(projected,[{front:"front",back:"back",hanger:true}]);
 await db.exec("set role service_role; update public.products set photos=array['front']; reset role;");
 assert.deepEqual((await db.query("select rail_views from public.products")).rows[0].rail_views,[]);
 await db.exec("set role service_role; insert into public.products(id,store_id,photos) values(gen_random_uuid(),'"+shop+"',array['legacy']); reset role;");
 assert.equal((await db.query("select count(*)::integer as n from public.products")).rows[0].n,2);
 }finally{await db.close();}
});
