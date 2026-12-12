import {test} from "node:test";
import assert from "node:assert/strict";
import {basketKey,readBasket,writeBasket,sanitizeBasket} from "../src/features/storefront/shared/basket-storage.ts";
import {productionBillingVars,productionWorkerConfig} from "../scripts/fundacao/configure-production-worker.mjs";
import {verifyBillingBindings} from "../scripts/fundacao/verify-production-billing-bindings.mjs";
import {extractFinancialCron,verifiedFinancialCron} from "../scripts/fundacao/observe-production-billing-cron.mjs";
const products=[{id:"p",variants:[{id:"a",stock:3},{id:"b",stock:0},{id:"c",stock:2000}]}];
const requestKey="11111111-1111-4111-8111-111111111111";
test("basket persists on reload, retains idempotency and isolates stores",()=>{
 const data=new Map();
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 const key=basketKey({id:"one",slug:"shop"});
 writeBasket(storage,key,{cart:{a:2},requestKey});
 assert.deepEqual(readBasket(storage,key,products),{cart:{a:2},requestKey});
 assert.deepEqual(readBasket(storage,basketKey({id:"two",slug:"shop"}),products),{cart:{}});
 writeBasket(storage,key,{cart:{}});
 assert.deepEqual(readBasket(storage,key,products),{cart:{}});
 storage.setItem(key,"bad json");assert.deepEqual(readBasket(storage,key,products),{cart:{}});
});
test("basket never restores unavailable, foreign, fractional or excessive items",()=>{
 assert.deepEqual(sanitizeBasket({cart:{a:7,b:1,c:9999,d:4},requestKey},products),{cart:{a:3,c:999},requestKey:undefined});
 assert.deepEqual(sanitizeBasket({cart:{a:1.2},requestKey},products),{cart:{},requestKey:undefined});
});
test("release preserves financial schedule and configures five-minute GC and sanitized logging",()=>{
 const before={name:"nova-katalu",triggers:{crons:["*/15 * * * *"]},compatibility_flags:["nodejs_compat"],vars:{A:"B",BILLING_CANONICAL_BUNDLE_ENABLED:"false",BILLING_NEW_CONTRACTS_ENABLED:"true"}};
 const result=productionWorkerConfig(before);
 assert.deepEqual(result.triggers.crons,["*/15 * * * *","*/5 * * * *"]);
 assert.deepEqual(result.compatibility_flags,[...before.compatibility_flags,"fetch_redirect_error","nodejs_compat_populate_process_env"]);
 assert.deepEqual(result.vars,{
   ...before.vars,
   ASAAS_MODE:"production",
   BILLING_CANONICAL_BUNDLE_ENABLED:"true",
   BILLING_DURABLE_DRAIN_ENABLED:"true",
   BILLING_RECONCILE_ENABLED:"true",
   BILLING_CONTROLLED_INITIAL_SALE_ENABLED:"false",
   BILLING_NEW_CONTRACTS_ENABLED:"false",
   BILLING_COMMERCIAL_GATEWAY_PRODUCTION_ENABLED:"false",
 });
 assert.equal(result.observability.enabled,true);
 assert.equal(result.observability.logs.enabled,true);
 assert.equal(result.observability.logs.invocation_logs,false);
 assert.deepEqual(productionWorkerConfig(result),result);
});

test("release checks deployed billing bindings without requiring secret values",()=>{
 const flags=Object.entries(productionBillingVars).map(([name,text])=>({name,text,type:"plain_text"}));
 const account={name:"ASAAS_PLATFORM_ACCOUNT_ID",type:"secret_text"};
 const wallet={name:"ASAAS_PLATFORM_WALLET_ID",type:"plain_text",text:requestKey};
 const compatibility_flags=["fetch_redirect_error"];
 assert.doesNotThrow(()=>verifyBillingBindings({compatibility_flags,bindings:[...flags,account,wallet]}));
 assert.throws(()=>verifyBillingBindings({bindings:[...flags,account,wallet]}),/redirecionamento/);
 assert.throws(()=>verifyBillingBindings({compatibility_flags,bindings:[...flags,account]}),/ASAAS_PLATFORM_WALLET_ID/);
 assert.throws(()=>verifyBillingBindings({compatibility_flags,bindings:[...flags,account,{...wallet,text:"invalid"}]}),/ASAAS_PLATFORM_WALLET_ID/);
 const openSales=flags.map(flag=>flag.name==="BILLING_NEW_CONTRACTS_ENABLED"?{...flag,text:"true"}:flag);
 assert.throws(()=>verifyBillingBindings({compatibility_flags,bindings:[...openSales,account,wallet]}),/BILLING_NEW_CONTRACTS_ENABLED/);
});

test("financial tail keeps only approved cron fields and detects wallet failure",()=>{
 const stages=["billing_account","billing_wallet","durable_queue","incremental_scan","internal_http"];
 const records=stages.map(stage=>({event:"scheduled_job",routine:"billing",stage,result:"ok",sensitive:"hidden"}));
 const event={event:{cron:"*/15 * * * *"},logs:[{message:["unrelated"]},
   ...records.map(record=>({message:[JSON.stringify(record)]}))]};
 const entries=extractFinancialCron(event);
 assert.equal(entries.length,stages.length);
 assert.equal(verifiedFinancialCron(entries),true);
 assert.equal(JSON.stringify(entries).includes("hidden"),false);
 assert.deepEqual(extractFinancialCron({...event,event:{cron:"*/5 * * * *"}}),[]);
 assert.equal(verifiedFinancialCron(entries.filter(entry=>entry.stage!=="incremental_scan")),false);
 assert.equal(verifiedFinancialCron([...entries,{stage:"billing_wallet",result:"failed"}]),false);
});
