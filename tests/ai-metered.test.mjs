import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";
const id=n=>"20000000-0000-4000-8000-"+String(n).padStart(12,"0");
test("metered credits: real usage, cache, promotional split, exact fractional balance, retries and tenant isolation",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`);
 await db.exec(await readFile("supabase/migrations/20261130185431_202611300001_core.sql","utf8"));
 await db.exec("alter table stores add column suspended_at timestamptz;alter table categories add column photo text;alter table variants add column attributes jsonb not null default '{}';alter table subscriptions add column provider_environment text not null default 'sandbox',add column customer_ref text;");
 for(const p of ["20261202213000_ai_workspace_foundation.sql","20261202215500_ai_topups_control.sql","20261202232000_ai_metered_credits.sql","20261202234500_ai_financial_report.sql","20261202235000_ai_versioned_pricing.sql","20261203000100_ai_weekly_credit_exclusions.sql"])await db.exec(await readFile("supabase/migrations/"+p,"utf8"));
 const owner=id(1),other=id(2),shop=id(3),second=id(4),conversation=id(5);
 await db.query("insert into auth.users values($1),($2)",[owner,other]);
 await db.query("insert into stores(id,owner_id,slug,onboarding_step) values($1,$2,'loja-a',6),($3,$4,'loja-b',6)",[shop,owner,second,other]);
 await db.query("insert into subscriptions(store_id,status,paid_until,customer_ref) values($1,'active',current_date+10,'cus_a'),($2,'active',current_date+10,'cus_b')",[shop,second]);
 await db.query("insert into ai_wallets(store_id,balance_cents) values($1,990),($2,500)",[shop,second]);
 await db.exec("update ai_config set enabled=true,paid_enabled=true,topups_enabled=true,pilot_only=false,metered_enabled=true,weekly_credits=750");
 const reserve=(s,u,n,mode="assistant",goal="chat")=>db.query("select ai_reserve_metered($1,$2,$3,$4,$5,$6,'teste') result",[s,u,id(n),mode==="assistant"?conversation:id(100+n),mode,goal]);
 const state=async(s)=> (await db.query("select ai_credit_state($1) result",[s])).rows[0].result;
 const finish=(s,n,ok,model,usage,object=null)=>db.query("select ai_finish_metered($1,$2,$3,'resultado',null,$4,$5,$6::jsonb)",[s,id(n),ok,object,model,JSON.stringify(usage)]);
 const text={input_tokens:1000,output_tokens:100,input_tokens_details:{cached_tokens:100,cache_write_tokens:500,cache_write_tokens_details:{ttl_30m_tokens:400,ttl_12h_tokens:100}},output_tokens_details:{reasoning_tokens:50}};
 const cost=166000;
 assert.equal(Number((await db.query("select ai_cost_nano('gpt-6-luna','assistant',$1::jsonb) n",[JSON.stringify(text)])).rows[0].n),cost);
 await db.exec("set role authenticated");await assert.rejects(db.query("select ai_credit_state($1)",[shop]),/permission denied/);await assert.rejects(db.query("select ai_meter_summary()"),/permission denied/);await db.exec("reset role");
 await assert.rejects(reserve(shop,other,10),/AI_ACCESS/);
 await reserve(shop,owner,11);assert.equal((await state(shop)).free_credits,450);
 await finish(shop,11,true,"gpt-6-luna",text);await finish(shop,11,true,"gpt-6-luna",text);
 assert.deepEqual(await state(shop),{balance_credits:9900,free_credits:746});
 assert.equal((await state(second)).balance_credits,5000);
 await reserve(shop,owner,12,"studio","banner");
 const img={input_tokens:2600,output_tokens:200,input_tokens_details:{text_tokens:300,image_tokens:2300}};
 await finish(shop,12,true,"gpt-image-2.5-sunburst",img,"vitrina-ai/test.webp");
 // cost 25.9M nano USD = ceil(621.6) credits. Free balance falls to 124.
 assert.equal((await state(shop)).free_credits,124);assert.equal((await state(shop)).balance_credits,9900);
 await db.exec("update ai_config set weekly_credits=626");
 await reserve(shop,owner,13);await finish(shop,13,true,"gpt-6-luna",text);
 assert.equal((await state(shop)).balance_credits,9896);
 assert.equal((await db.query("select credit_remainder from ai_wallets where store_id=$1",[shop])).rows[0].credit_remainder,6);
 await reserve(shop,owner,14);await finish(shop,14,false,null,{});
 assert.equal((await state(shop)).balance_credits,9896);
 const summary=(await db.query("select ai_meter_summary() result")).rows[0].result;
 assert.equal(summary.paid_credits,4);assert.equal(summary.free_credits,626);assert.equal(summary.cost_nano_usd,25900000+2*cost);
 const rows=(await db.query("select ai_meter_recent() result")).rows[0].result;assert.ok(rows.every(t=>t.store_name==="loja-a"));
 await db.exec("update ai_turns set created_at=now()-interval '2 minutes';update ai_config set weekly_credits=0");
 // Small text reservations use the server-estimated input and capped output, rather than a fixed 300.
 const dynamic=(n)=>db.query("select ai_reserve_metered_v2($1,$2,$3,$4,'assistant','chat','teste',1000,1600) result",[shop,owner,id(n),conversation]);
 await db.query("update ai_wallets set balance_cents=3,credit_remainder=0 where store_id=$1",[shop]);
 const small=(await dynamic(30)).rows[0].result;assert.equal(small.reserved_credits,26);
 await db.exec("update ai_config set fx_milli=8000,markup_milli=5000,rates=jsonb_set(rates,'{text_output}','1000')");
 await finish(shop,30,true,"gpt-6-luna",text);
 assert.equal((await state(shop)).balance_credits,26); // old snapshot: four credits, despite new pricing
 await db.query("update ai_wallets set balance_cents=100 where store_id=$1",[shop]);
 const next=(await dynamic(31)).rows[0].result;assert.equal(next.reserved_credits,74);
 await finish(shop,31,true,"gpt-6-luna",text);
 const recent=(await db.query("select pricing_fx_milli,pricing_markup_milli,paid_credits,cost_nano_usd from ai_turns where id=$1",[id(31)])).rows[0];
 assert.equal(recent.pricing_fx_milli,8000);assert.equal(recent.pricing_markup_milli,5000);assert.equal(recent.paid_credits,9);assert.equal(Number(recent.cost_nano_usd),216000);
 const report=(await db.query("select ai_financial_report(null,null,$1) result",[shop])).rows[0].result;
 assert.equal(Number(report.summary.cost_brl_nano),6*(25900000+3*cost)+8*216000);
 await db.exec("update ai_config set weekly_credits=750");
 await db.query("insert into ai_weekly_credit_exclusions(store_id) values($1)",[shop]);
 const paidOnly=await state(shop);
 assert.equal(paidOnly.free_credits,0);
 assert.equal((await state(second)).free_credits,750);
 await dynamic(33);
 await finish(shop,33,true,"gpt-6-luna",text);
 assert.deepEqual(await state(shop),{free_credits:0,balance_credits:paidOnly.balance_credits-9});
 await db.query("delete from ai_weekly_credit_exclusions where store_id=$1",[shop]);
 assert.ok((await state(shop)).free_credits>0);
 await assert.rejects(db.exec("update ai_config set rates='{}'"),/check constraint/);
 await db.exec("set role authenticated");await assert.rejects(dynamic(32),/permission denied/);await db.exec("reset role");

 }finally{await db.close();}
});
