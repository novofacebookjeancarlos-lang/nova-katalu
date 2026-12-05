// Existing application HTTP handlers; mock provider and Supabase wire transport;
// all economic state, ACLs, fencing and wallet effects use actual PG17.
import assert from "node:assert/strict";
import {createServer as httpServer} from "node:http";
import {randomUUID} from "node:crypto";
import {createServer as viteServer} from "vite";
import {database,fixtureTransport,tokenFor,literal as q,actor,shop,session,admin,adminSession,account,wallet,serviceKey} from "./roberto-http-fixture.mjs";

const sql=database(process.argv[2]);
const planOffer=randomUUID(),topupOffer=randomUUID(),planOp=randomUUID(),topupOp=randomUUID();
const slug="roberto-http-fixture";
assert.equal(sql("select environment from public.platform_billing_environment where singleton;"),"sandbox");
assert.equal(sql("select public.billing_commercial_release_marker();"),"roberto-adao-atomic-v3");
assert.equal(sql("select public.billing_single_admission_ready();"),"t");
assert.equal(sql("select count(*) from billing_private.jobs where kind='payment' and state in ('queued','processing');"),"0");
sql("insert into auth.users(id,email,email_confirmed_at) values("+q(actor)+",'roberto-http@example.invalid',now());"+
 "insert into auth.sessions(id,user_id,aal,not_after) values("+q(session)+","+q(actor)+",'aal1',now()+interval '1 hour');"+
 "insert into public.stores(id,owner_id,slug,onboarding_step) values("+q(shop)+","+q(actor)+","+q(slug)+",6);"+
 "insert into commercial_private.offers(id,service_code,price_version,label,cycle,unit_cents,min_quantity,max_quantity,limits,sellable,feature_enabled) values"+
 "("+q(planOffer)+",'plan','roberto-http-v1','Fixture plan','MONTHLY',1490,1,1,'{}',true,true),"+
 "("+q(topupOffer)+",'ai.topup','roberto-http-v1','Fixture AI','ONE_TIME',990,1,1,'{}',true,true);"+
 "insert into commercial_private.offer_availability(service_code,current_offer_id,sales_enabled,feature_enabled) values"+
 "('plan',"+q(planOffer)+",true,true),('ai.topup',"+q(topupOffer)+",true,true) on conflict(service_code) do update set current_offer_id=excluded.current_offer_id,sales_enabled=true,feature_enabled=true;"+
 "update public.ai_config set enabled=true,paid_enabled=true,topups_enabled=true,pilot_only=false,minimum_topup_cents=990,metered_enabled=true where singleton;");
const quote=offer=>sql("select public.commercial_create_quote("+q(shop)+","+q(actor)+",'sandbox',"+q(account)+","+q(offer)+",1,(clock_timestamp() at time zone 'America/Sao_Paulo')::date+1)->>'quoteId';");
const balance=()=>Number(sql("select coalesce((select balance_cents from public.ai_wallets where store_id="+q(shop)+"),0);"));
const state=op=>sql("select state from commercial_private.operations where id="+q(op)+";");
const access=()=>sql("select public.store_access_allowed("+q(shop)+");");
const webhookKey="fixture-webhook-token-00000000",jobKey="fixture-job-token-000000000000";
delete process.env.ASAAS_PRODUCTION_KEY;
Object.assign(process.env,{ASAAS_MODE:"sandbox",ASAAS_SANDBOX_KEY:"fixture-asaas-key",ASAAS_PLATFORM_ACCOUNT_ID:account,ASAAS_PLATFORM_WALLET_ID:wallet,
 SUPABASE_URL:"https://roberto-fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:serviceKey,VITE_SUPABASE_URL:"https://roberto-fixture.invalid",VITE_SUPABASE_PUBLISHABLE_KEY:"fixture-public-key",
 ASAAS_WEBHOOK_TOKEN:webhookKey,BILLING_JOB_TOKEN:jobKey,BILLING_DURABLE_EVENTS_ENABLED:"true",BILLING_DURABLE_DRAIN_ENABLED:"true",BILLING_RECONCILE_ENABLED:"false",BILLING_EXTERNAL_EFFECTS_ENABLED:"false",BILLING_MAINTENANCE_ENABLED:"false",BILLING_NEW_CONTRACTS_ENABLED:"true",BILLING_COMMERCIAL_GATEWAY_ENABLED:"true"});
const merchantToken=tokenFor(actor,session,"aal1"), adminToken=tokenFor(admin,adminSession,"aal2"), weakAdmin=tokenFor(admin,adminSession,"aal1");
const transport=fixtureTransport(sql),nativeFetch=globalThis.fetch;
globalThis.fetch=transport.fetchFixture;
let vite,server;
try{
 vite=await viteServer({configFile:false,envFile:false,appType:"custom",server:{middlewareMode:true,hmr:false}});
 const routes={};
 for(const [url,file] of [["/api/billing/start","api.billing.start"],["/api/billing/webhook","api.billing.webhook"],["/api/billing/reconcile","api.billing.reconcile"],["/api/control/accounts","api.control.accounts"]]){
  const m=await vite.ssrLoadModule("/src/routes/"+file+".ts");
  const handler=m.Route.options.server.handlers.POST;
  assert.equal(typeof handler,"function");routes[url]=handler;
 }
 server=httpServer(async(req,res)=>{
  try{
   const handler=routes[req.url];assert(handler&&req.method==="POST");
   const parts=[];for await(const part of req)parts.push(part);
   const request=new Request("http://fixture.local"+req.url,{method:req.method,headers:req.headers,body:Buffer.concat(parts)});
   const result=await handler({request});
   res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
  }catch(e){console.error("HTTP fixture",e);res.writeHead(500);res.end();}
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const post=async(path,body,headers,expected)=>{
  const result=await nativeFetch("http://127.0.0.1:"+server.address().port+path,{method:"POST",headers:{"content-type":"application/json",...headers},body:JSON.stringify(body)});
  const content=await result.text();assert.equal(result.status,expected,path+" "+content);return content?JSON.parse(content):null;
 };
 const merchant={authorization:"Bearer "+merchantToken};
 const checkout=(body,status=200)=>post("/api/billing/start",{slug,...body},merchant,status);
 const accept=(offer,operationId,expectedTotalCents)=>checkout({action:"acceptQuote",quoteId:quote(offer),operationId,expectedTotalCents,priceVersion:"roberto-http-v1",confirmed:true,billingName:"Fixture Customer",cpfCnpj:"52998224725"});
 const recover=operationId=>checkout({action:"recoverQuote",operationId});
 const event=(id,payment,secret=webhookKey,status=200)=>post("/api/billing/webhook",{id,event:"PAYMENT_RECEIVED",account:{id:account},payment:{id:payment,status:"RECEIVED",value:9999}},{"asaas-access-token":secret},status);
 const drain=(status=200)=>post("/api/billing/reconcile",{},{"x-billing-job-token":jobKey},status);
 const control=(token,status)=>post("/api/control/accounts",{op:"reconcile_payment",payment:"pay_http_plan",reason:"Fixture reconciliation"},token?{authorization:"Bearer "+token}:{},status);
 delete process.env.ASAAS_PLATFORM_ACCOUNT_ID;
 await event("evt_http_missing_config","pay_http_plan",webhookKey,503);await drain(503);
 assert.equal(sql("select count(*) from billing_private.jobs where job_key=\'evt_http_missing_config\';"),"0");
 process.env.ASAAS_PLATFORM_ACCOUNT_ID=account;
 const nonPayment={id:"evt_http_nonpayment",event:"ACCOUNT_UPDATED",account:{id:account}};
 for(let i=0;i<2;i++)await post("/api/billing/webhook",nonPayment,{"asaas-access-token":webhookKey},200);
 await event("evt_http_nonpayment","pay_http_plan");
 assert.equal(sql("select count(*) from billing_private.webhook_classifications where event_key=\'evt_http_nonpayment\';"),"2");
 assert.equal(sql("select count(*) from billing_private.jobs where job_key=\'evt_http_nonpayment\';"),"0");
 console.log("HTTP PASS missing configuration, nonpayment classification and collision");
 assert.equal(access(),"f");
 assert.equal((await accept(planOffer,planOp,1490)).state,"reconciling");
 assert.equal(transport.posts.subscription,1);
 assert.equal((await recover(planOp)).pix.amountCents,1490);
 assert.equal(transport.posts.subscription,1);
 assert.equal(access(),"f");
 await drain(); // malicious webhook status is not evidence; GET still pending
 assert.equal(access(),"f");assert.equal(state(planOp),"pending");
 await event("evt_http_bad","pay_http_plan","incorrect",401);
 process.env.BILLING_DURABLE_DRAIN_ENABLED="false";
 transport.payments.get("pay_http_plan").status="RECEIVED";
 await event("evt_http_plan","pay_http_plan");await event("evt_http_plan","pay_http_plan");
 assert.equal(access(),"f");await drain(503);assert.equal(access(),"f");
 transport.payments.set("pay_http_external",{id:"pay_http_external",customer:"cus_http",billingType:"PIX",currency:"BRL",value:10,dueDate:new Date().toISOString().slice(0,10),status:"RECEIVED"});
 await event("evt_http_external","pay_http_external");
 process.env.BILLING_DURABLE_DRAIN_ENABLED="true";await drain(503);
 assert.equal(sql("select state from billing_private.jobs where job_key=\'evt_http_external\';"),"quarantined");
 assert.equal(sql("select count(*) from public.billing_charges where provider_payment_id=\'pay_http_external\';"),"0");
 assert.equal(state(planOp),"confirmed");assert.equal(access(),"t");
 assert.equal(sql("select count(*) from commercial_private.coverage where charge_id='pay_http_plan';"),"1");
 assert.equal(sql("select count(*) from commercial_private.financial_observations f join billing_private.observations o on f.source_job_id=o.job_id where o.payment_id='pay_http_plan' and f.disposition='retain';"),"1");
 console.log("HTTP PASS quote, timeout recovery, verified plan, durable admission and coverage");
 assert.equal((await accept(topupOffer,topupOp,990)).pix.amountCents,990);assert.equal(balance(),0);await drain();assert.equal(balance(),0);
 transport.payments.get("pay_http_topup").status="RECEIVED";
 await event("evt_http_topup","pay_http_topup");await event("evt_http_topup","pay_http_topup");await drain();
 assert.equal(state(topupOp),"confirmed");assert.equal(balance(),990);assert.equal(transport.posts.topup,1);
 console.log("HTTP PASS AI topup and duplicate delivery");
 const controlJobs=()=>JSON.parse(sql("select coalesce(jsonb_agg(to_jsonb(j) order by id),'[]'::jsonb) from billing_private.jobs j where payment_id='pay_http_plan' and job_key like 'control-v3:%';"));
 const controlAudit=()=>Number(sql("select count(*) from control_private.account_operations where actor_id="+q(admin)+" and target_id="+q(shop)+" and action='reconcile_payment' and outcome='requested' and reason='Fixture reconciliation';"));
 await control(null,401);await control(weakAdmin,403);await control(merchantToken,403);
 assert.equal(controlJobs().length,0);assert.equal(controlAudit(),0);
 const payment=transport.payments.get("pay_http_plan");payment.status="REFUNDED";payment.refunds=[{status:"DONE",value:14.9}];
 const requested=await control(adminToken,202);assert.equal(requested.reconciliation,"queued");assert.equal(access(),"t");
 const [job,...extraJobs]=controlJobs();assert(job);assert.equal(extraJobs.length,0);
 assert.equal(job.environment,"sandbox");assert.equal(job.provider,"asaas");assert.equal(job.account_id,account);
 assert.equal(job.kind,"payment");assert.equal(job.event_type,"PAYMENT_RECONCILE");assert.equal(job.payment_id,"pay_http_plan");
 assert.equal(job.store_id,null);assert.equal(job.state,"queued");assert.equal(job.attempts,0);
 assert.match(job.job_key,/^control-v3:[0-9a-f-]{36}$/);assert.equal(controlAudit(),1);
 assert.equal((await control(adminToken,202)).reconciliation,"queued");
 assert.equal(controlJobs().length,1);assert.equal(controlJobs()[0].id,job.id);assert.equal(controlAudit(),2);
 assert.equal(access(),"t");assert.equal(sql("select status from public.billing_charges where provider_payment_id='pay_http_plan';"),"paid");
 console.log("HTTP PASS Control job identity, audit and duplicate request reuse");
 await drain();assert.equal(access(),"f");
 const [processed]=controlJobs();assert.equal(processed.id,job.id);assert.equal(processed.state,"done");assert.equal(processed.attempts,1);
 assert.equal(sql("select count(*) from billing_private.observations o join commercial_private.financial_observations f on f.source_job_id=o.job_id where o.job_id="+Number(job.id)+" and o.payment_id='pay_http_plan' and o.provider_status='REFUNDED' and o.result='applied' and o.refund_done_cents=1490 and f.disposition='revoke';"),"1");
 assert.equal(sql("select status from public.billing_charges where provider_payment_id='pay_http_plan';"),"reversed");
 await event("evt_http_late_delivery","pay_http_plan");await drain();assert.equal(access(),"f");
 assert.equal(balance(),990);assert.equal(controlAudit(),2);
 sql("delete from auth.sessions where id="+q(adminSession)+";");
 await control(adminToken,403);assert.equal(controlJobs().length,1);assert.equal(controlAudit(),2);
 assert.deepEqual(transport.posts,{customer:1,subscription:1,topup:1});
 console.log("HTTP PASS Control MFA, queued reconciliation, refund coverage revocation, live session check");
 console.log("ROBERTO HTTP PG17 PASS (route handlers + mocked provider/Auth/REST transport, real database)");
}finally{
 globalThis.fetch=nativeFetch;
 if(server)await new Promise(resolve=>server.close(resolve));
 if(vite)await vite.close();
}
