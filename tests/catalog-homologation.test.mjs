import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {validTikTok} from "../src/features/storefront/config/footer.ts";
test("TikTok aceita perfil e subdomínio, rejeita outra rede e domínios enganosos",()=>{
 for(const url of ["","https://www.tiktok.com/@loja","https://vm.tiktok.com/video"])assert.ok(validTikTok(url));
 for(const url of ["https://instagram.com/loja","https://tiktok.com.example.org/","https://eviltiktok.com","javascript:alert(1)","https://tiktok.com@evil.test/"])assert.equal(validTikTok(url),false);
});
test("Catálogo verifica escopo JWT, direitos, arquivamento e restauração",async()=>{
 const db=new PGlite();
 const shop="11111111-1111-4111-8111-111111111111",item="22222222-2222-4222-8222-222222222222";
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create schema commercial_private;create schema personalized_private;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function commercial_private.owner_verified(uuid,uuid) returns boolean language sql as $$select coalesce($1=$2,false)$$;
 create function personalized_private.lock_shop(uuid) returns void language sql as $$select 1$$;
 create function commercial_private.rights(uuid) returns jsonb language sql as $$select jsonb_build_object('allowed',true,'publicAllowed',$1='${shop}','limits','{"products":10,"photos_per_product":5}'::jsonb)$$;
 create table public.products(id uuid,store_id uuid,visible boolean);create table stores(id uuid);
 insert into stores values('${shop}');insert into products values('${item}','${shop}',true);`);
 for(const file of ["20261205130014_reconstruction_felipe_operational_access_adao_adapter","20261209110348_catalog_scope_and_product_archive"])
 await db.exec(await readFile(new URL("../supabase/migrations/"+file+".sql",import.meta.url),"utf8"));
 const order=id=>db.query("select public.commercial_operational_access($1,'catalog.order')->'allowed' as ok",[id]);
 const archive=value=>db.query("select public.merchant_archive_product($1,$2,$3)",[shop,item,value]);
 await db.exec(`set request.jwt.claims='{"role":"authenticated"}';set test.uid='${item}'`);
 await assert.rejects(order(shop),/COMMERCIAL_OPERATION_SCOPE/);
 await assert.rejects(archive(true),/PRODUCT_SCOPE/);
 await db.exec(`set request.jwt.claims='{"role":"service_role"}'`);
 assert.equal((await order(shop)).rows[0].ok,true);
 assert.equal((await order(item)).rows[0].ok,false);
 await db.exec(`set test.uid='${shop}';set request.jwt.claims='{"role":"authenticated"}'`);
 await archive(true);
 await assert.rejects(db.exec("update products set visible=true"),/archived_product_is_hidden/);
 await archive(false);
 assert.deepEqual((await db.query("select visible,archived_at from products")).rows,[{visible:false,archived_at:null}]);
 }finally{await db.close();}
});
