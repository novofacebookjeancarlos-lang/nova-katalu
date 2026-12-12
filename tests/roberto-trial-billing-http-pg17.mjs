// Real route, canonical provider and PG17, with disconnected synthetic Asaas.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createServer as viteServer} from "vite";
import {database,fixtureTransport,tokenFor,literal as q,actor,shop,session,account,wallet,serviceKey} from "./roberto-http-fixture.mjs";
const sql=database(process.argv[2],"roberto_trial_http");
const op=randomUUID(),hook="fixture-webhook-token-00000000";
sql("update public.platform_billing_environment set environment='production' where singleton;"+
 "insert into billing_private.accounts(environment,account_id,wallet_id,production_sales_approved) values('production',"+q(account)+","+q(wallet)+",true);"+
 "insert into auth.users(id,email,email_confirmed_at) values("+q(actor)+",'trial-billing@example.invalid',now());"+
 "insert into auth.sessions(id,user_id,aal,not_after) values("+q(session)+","+q(actor)+",'aal1',now()+interval '1 hour');"+
 "insert into public.stores(id,owner_id,slug,onboarding_step) values("+q(shop)+","+q(actor)+",'trial-billing-http',6);");
delete process.env.ASAAS_SANDBOX_KEY;
Object.assign(process.env,{ASAAS_MODE:"production",ASAAS_PRODUCTION_KEY:"fixture-asaas-key",ASAAS_PLATFORM_ACCOUNT_ID:account,ASAAS_PLATFORM_WALLET_ID:wallet,
 SUPABASE_URL:"https://roberto-fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:serviceKey,VITE_SUPABASE_URL:"https://roberto-fixture.invalid",VITE_SUPABASE_PUBLISHABLE_KEY:"fixture-public-key",
 ASAAS_WEBHOOK_TOKEN:hook,BILLING_DURABLE_DRAIN_ENABLED:"true",BILLING_RECONCILE_ENABLED:"true",BILLING_EXTERNAL_EFFECTS_ENABLED:"false",
 BILLING_NEW_CONTRACTS_ENABLED:"true",BILLING_COMMERCIAL_GATEWAY_PRODUCTION_ENABLED:"true",BILLING_CANONICAL_BUNDLE_ENABLED:"true"});
const token=tokenFor(actor,session,"aal1"),transport=fixtureTransport(sql,{canonical:true,environment:"production"}),nativeFetch=globalThis.fetch;
globalThis.fetch=transport.fetchFixture;
let vite;
try{
 vite=await viteServer({configFile:false,envFile:false,appType:"custom",server:{middlewareMode:true,hmr:false}});
 const api=await vite.ssrLoadModule("/src/features/commercial-core/canonical-api.server.ts");
 const {dispatchDueTrialBilling}=await vite.ssrLoadModule("/src/features/commercial-core/trial-billing-dispatch.server.ts");
 const {drainBillingQueue}=await vite.ssrLoadModule("/src/features/platform-subscription/billing-durable-queue.server.ts");
 const {adminDb}=await vite.ssrLoadModule("/src/lib/asaas.server.ts");
 const db=adminDb(),headers={authorization:"Bearer "+token,"content-type":"application/json"};
 const get=async()=>{const r=await api.commercialGet(new Request("http://fixture.local/api/commercial?view=state",{headers}));assert.equal(r.status,200);return (await r.json()).state;};
 const post=async(body,status=200)=>{const r=await api.commercialPost(new Request("http://fixture.local/api/commercial",{method:"POST",headers,body:JSON.stringify(body)}));const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data;};
 const partnerGet=await api.commercialGet(new Request("http://fixture.local/api/commercial?view=state",{headers}));
 if(partnerGet.status===404){
  for(const view of ["catalog","state"]){
   const res=await api.commercialGet(new Request("http://fixture.local/api/commercial?view="+view,{headers}));
   assert.equal(res.status,404,"merchant catalog/state must be unavailable to partners");
  }
  for(const action of ["quote","accept","trial","payBundle","recoverBundle","quoteDetails"]){
   await post({action,operationId:op,confirmed:true},404);
  }
  assert.equal(transport.posts.customer,0);
  assert.equal(transport.posts.subscription,0);
  console.log("PARTNER HTTP PASS no public merchant contracts, quote, trial, payment or provider effects");
 }else{
 assert.equal((await get()).trialEligible,true);
 const base=sql("select current_offer_id from commercial_private.offer_availability where service_code='plan.catalog.base';");
 const quoted=await post({action:"quote",items:[{offerId:base,quantity:1}]});
 await post({action:"accept",operationId:op,quoteId:quoted.quote.quoteId,expectedHash:quoted.quote.quoteHash,confirmed:true},202);
 await post({action:"trial",operationId:op,confirmed:true},400);
 await post({action:"trial",operationId:op,confirmed:true,automaticBilling:true,billingName:"Invalid",cpfCnpj:"123"},400);
 assert.equal(transport.posts.customer,0);
 const body={action:"trial",operationId:op,confirmed:true,automaticBilling:true,billingName:"Fixture Customer",cpfCnpj:"52998224725"};
 const trial=await post(body);
 assert.equal(trial.trial.paid,false);assert.equal((await post(body)).trial.reused,true);
 const state=await get();assert.equal(state.source,"trial");assert.equal(state.allowed,true);assert.equal(state.trialBilling.monthlyCents,1490);assert.equal(state.trialBilling.canCancel,true);
 assert.equal(transport.posts.customer,1);assert.equal(transport.posts.subscription,0);
 assert.deepEqual(await dispatchDueTrialBilling(db,"production"),{done:0,failed:0});
 await post({action:"payBundle",operationId:op},409);
 assert.equal(transport.posts.subscription,0);
 // Advance only the synthetic trial date. First provider response is lost
 // after the fixture has created the real-shaped subscription and invoice.
 sql("update commercial_private.grants set valid_from=((now() at time zone 'America/Sao_Paulo')::date-7),valid_until_exclusive=(now() at time zone 'America/Sao_Paulo')::date where store_id="+q(shop)+";");
 assert.equal((await get()).allowed,false);
 assert.deepEqual(await dispatchDueTrialBilling(db,"production"),{done:0,failed:1});
 assert.equal(transport.posts.subscription,1);
 assert.deepEqual(await dispatchDueTrialBilling(db,"production"),{done:0,failed:0});
 sql("update billing_private.trial_billing_schedules set last_attempt_at=clock_timestamp()-interval '6 minutes' where operation_id="+q(op)+";");
 assert.deepEqual(await dispatchDueTrialBilling(db,"production"),{done:1,failed:0});
 assert.equal(transport.posts.subscription,1);assert.equal(transport.posts.customer,1);
 assert.equal(transport.payments.get("pay_http_plan").status,"PENDING");
 await drainBillingQueue(db,"production");
 assert.equal((await get()).allowed,false,"invoice issuance is not settlement");
 transport.payments.get("pay_http_plan").status="RECEIVED";
 sql("select public.billing_admit_asaas('production',"+q(account)+",'evt_trial_paid','PAYMENT_RECEIVED','pay_http_plan');");
 await drainBillingQueue(db,"production");
 assert.equal((await get()).source,"paid");
 assert.equal((await get()).allowed,true);
 assert.equal(transport.posts.subscription,1);
 console.log("TRIAL HTTP PASS trial-first consent, customer only, no early invoice, due-only dispatch, lost response recovery, verified paid rights");
}
}finally{globalThis.fetch=nativeFetch;await vite?.close();}
