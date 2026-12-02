import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
import {parseProposal} from "../src/features/merchant-ai/contracts.ts";
const id=n=>"30000000-0000-4000-8000-"+String(n).padStart(12,"0");
test("action schemas reject invalid identifiers, empty edits, zero quantity and unlisted actions",()=>{
 const b={reply:"Confira",action:"update_product",name:null,description:null,price_cents:7990,category:null,variants:[],target_id:id(1)};
 assert.equal(parseProposal(b).proposal.price_cents,7990);
 assert.throws(()=>parseProposal({...b,target_id:"*"}));assert.throws(()=>parseProposal({...b,price_cents:null}));
 assert.throws(()=>parseProposal({...b,action:"adjust_stock",stock_delta:0,reason:"teste"}));
 assert.throws(()=>parseProposal({...b,action:"delete_product"}));
});
test("confirmed AI actions: stale snapshots, tenant scope, idempotent stock and catalog orders",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`);
 await db.exec(await readFile("supabase/migrations/20261130185431_202611300001_core.sql","utf8"));
 await db.exec(`alter table stores add column suspended_at timestamptz;alter table categories add column photo text;alter table variants add column attributes jsonb not null default '{}';alter table subscriptions add column provider_environment text not null default 'sandbox',add column customer_ref text;alter table orders add column confirmed_at timestamptz;
 create table stock_adjustments(id uuid primary key default gen_random_uuid(),store_id uuid not null,variant_id uuid not null,delta integer not null,balance integer not null,reason text not null);alter table stock_adjustments enable row level security;`);
 for(const p of ["20261202213000_ai_workspace_foundation.sql","20261202215500_ai_topups_control.sql","20261202232000_ai_metered_credits.sql","20261202234000_ai_confirmed_actions.sql"])await db.exec(await readFile("supabase/migrations/"+p,"utf8"));
 const owner=id(1),other=id(2),shop=id(3),second=id(4),product=id(5),foreign=id(6),variant=id(7),order=id(8);
 await db.query("insert into auth.users values($1),($2)",[owner,other]);
 await db.query("insert into stores(id,owner_id,slug,onboarding_step) values($1,$2,'loja-a',6),($3,$4,'loja-b',6)",[shop,owner,second,other]);
 await db.query("insert into subscriptions(store_id,status,paid_until) values($1,'active',current_date+10),($2,'active',current_date+10)",[shop,second]);
 await db.query("insert into products(id,store_id,name,price_cents) values($1,$2,'Produto A',1000),($3,$4,'Outro',500)",[product,shop,foreign,second]);
 await db.query("insert into variants(id,store_id,product_id,label,stock) values($1,$2,$3,'P',10)",[variant,shop,product]);
 await db.query("insert into orders(id,store_id,channel,status,buyer,total_cents,items,request_id) values($1,$2,'whatsapp','requested','Fixture',2000,$3::jsonb,$4)",[order,shop,JSON.stringify([{variant,quantity:2}]),id(9)]);
 await db.exec("update ai_config set enabled=true,pilot_only=false,metered_enabled=true");
 const proposal=async(n,plan)=>db.query("insert into ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,state,proposal) values($1,$2,$3,$4,'assistant','chat','teste','complete',$5::jsonb)",[id(n),shop,owner,id(10),JSON.stringify(plan)]);
 const apply=(n,s=shop,u=owner)=>db.query("select ai_apply_creation($1,$2,$3) result",[s,u,id(n)]);
 const current={name:"Produto A",description:"",price_cents:1000,visible:false};
 await proposal(11,{action:"update_product",target_id:product,name:null,description:null,price_cents:1200,visible:null,expected:current});
 await proposal(12,{action:"update_product",target_id:product,name:"desatualizado",expected:current});
 await proposal(13,{action:"update_product",target_id:foreign,name:"intruso",expected:{name:"Outro",description:"",price_cents:500,visible:false}});
 await db.exec("set role authenticated");await assert.rejects(apply(11),/permission denied/);await db.exec("reset role;set role service_role");
 await assert.rejects(apply(11,second,other),/AI_NOT_FOUND/);
 await apply(11);await apply(11);await assert.rejects(apply(12),/AI_STALE/);await assert.rejects(apply(13),/AI_NOT_FOUND/);
 assert.equal((await db.query("select price_cents from products where id=$1",[product])).rows[0].price_cents,1200);
 await proposal(14,{action:"adjust_stock",target_id:variant,stock_delta:3,reason:"Reposição",expected:{stock:10}});
 await apply(14);await apply(14);
 assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,13);
 await proposal(15,{action:"confirm_order",target_id:order,expected:{status:"requested",confirmed_at:null,total_cents:2000}});
 await apply(15);await apply(15);
 const confirmed=(await db.query("select confirmed_at from orders where id=$1",[order])).rows[0].confirmed_at;
 assert.ok(confirmed);assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,11);
 await proposal(16,{action:"cancel_order",target_id:order,expected:{status:"requested",confirmed_at:confirmed.toISOString(),total_cents:2000}});
 // Round trip the exact timestamp (Postgres precision), not JS milliseconds.
 await db.query("update ai_turns set proposal=jsonb_set(proposal,'{expected,confirmed_at}',to_jsonb((select confirmed_at from orders where id=$1))) where id=$2",[order,id(16)]);
 await apply(16);await apply(16);
 assert.equal((await db.query("select stock from variants where id=$1",[variant])).rows[0].stock,13);
 assert.equal((await db.query("select status from orders where id=$1",[order])).rows[0].status,"canceled");
 await db.exec("reset role");assert.equal((await db.query("select count(*)::int n from stock_adjustments")).rows[0].n,3);
 }finally{await db.close();}
});
