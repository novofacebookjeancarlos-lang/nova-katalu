// Real route handlers, synthetic Asaas/Auth/REST and disposable PG17.
// No production secrets, network or paid provider calls.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createServer as httpServer} from "node:http";
import {createServer as viteServer} from "vite";
import {database,fixtureTransport,tokenFor,literal as q,actor,shop,session,admin,adminSession,account,wallet,serviceKey} from "./roberto-http-fixture.mjs";
const sql=database(process.argv[2]),slug="canonical-http",other=randomUUID(),otherSession=randomUUID(),factor=randomUUID(),op=randomUUID(),cancel=randomUUID();
const approval=randomUUID();
const adminEmail="canonical-control@example.invalid";
sql("update public.platform_billing_environment set environment='production' where singleton;"+
 "insert into billing_private.accounts(environment,account_id,wallet_id) values('production',"+q(account)+","+q(wallet)+");"+
 "insert into auth.users(id,email,email_confirmed_at) values("+q(actor)+",'canonical-http@example.invalid',now()),("+q(other)+",'canonical-other@example.invalid',now()),("+q(admin)+","+q(adminEmail)+",now());"+
 "insert into public.platform_admins(user_id) values("+q(admin)+");"+
 "insert into auth.mfa_factors(id,user_id,factor_type,status) values("+q(factor)+","+q(admin)+",'totp','verified');"+
 "insert into auth.sessions(id,user_id,aal,not_after,factor_id) values("+q(adminSession)+","+q(admin)+",'aal2',now()+interval '1 hour',"+q(factor)+"),("+q(session)+","+q(actor)+",'aal1',now()+interval '1 hour',null),("+q(otherSession)+","+q(other)+",'aal1',now()+interval '1 hour',null);"+
 "insert into public.stores(id,owner_id,slug,onboarding_step) values("+q(shop)+","+q(actor)+","+q(slug)+",6);");
sql("CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('aal',current_setting('request.jwt.claim.aal',true),'session_id',current_setting('request.jwt.claim.session_id',true),'exp',current_setting('request.jwt.claim.exp',true)) $$;");
const baseOffer=sql("select current_offer_id from commercial_private.offer_availability where service_code='plan.catalog.base';");
const hook="fixture-webhook-token-00000000",jobKey="fixture-job-token-000000000000";
delete process.env.ASAAS_SANDBOX_KEY;
Object.assign(process.env,{ASAAS_MODE:"production",ASAAS_PRODUCTION_KEY:"fixture-asaas-key",ASAAS_PLATFORM_ACCOUNT_ID:account,ASAAS_PLATFORM_WALLET_ID:wallet,
 SUPABASE_URL:"https://roberto-fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:serviceKey,VITE_SUPABASE_URL:"https://roberto-fixture.invalid",VITE_SUPABASE_PUBLISHABLE_KEY:"fixture-public-key",
 ASAAS_WEBHOOK_TOKEN:hook,BILLING_JOB_TOKEN:jobKey,BILLING_DURABLE_DRAIN_ENABLED:"true",BILLING_RECONCILE_ENABLED:"true",BILLING_EXTERNAL_EFFECTS_ENABLED:"false",
 BILLING_MAINTENANCE_ENABLED:"false",BILLING_NEW_CONTRACTS_ENABLED:"false",BILLING_CONTROLLED_INITIAL_SALE_ENABLED:"true",BILLING_COMMERCIAL_GATEWAY_PRODUCTION_ENABLED:"false",BILLING_CANONICAL_BUNDLE_ENABLED:"true",
 PLATFORM_BOOTSTRAP_EMAIL:adminEmail,KATALU_CONTROL_REFUNDS_ENABLED:"true"});
const merchant=tokenFor(actor,session,"aal1"),outsider=tokenFor(other,otherSession,"aal1"),adminToken=tokenFor(admin,adminSession,"aal2"),weakAdmin=tokenFor(admin,adminSession,"aal1");
const transport=fixtureTransport(sql,{canonical:true,environment:"production"}),nativeFetch=globalThis.fetch;globalThis.fetch=transport.fetchFixture;
let vite,server;
try{
 vite=await viteServer({configFile:false,envFile:false,appType:"custom",server:{middlewareMode:true,hmr:false}});
 const routes={};
 for(const [path,file] of [["/api/commercial","api.commercial"],["/api/billing/account","api.billing.account"],["/api/billing/webhook","api.billing.webhook"],["/api/billing/reconcile","api.billing.reconcile"],["/api/control/accounts","api.control.accounts"]]){
  const m=await vite.ssrLoadModule("/src/routes/"+file+".ts");routes[path]=m.Route.options.server.handlers;
 }
 server=httpServer(async(req,res)=>{try{
  const pathname=new URL(req.url,"http://fixture.local").pathname,handler=routes[pathname]?.[req.method];if(!handler){res.writeHead(404);res.end();return;}
  const chunks=[];for await(const c of req)chunks.push(c);
  const request=new Request("http://fixture.local"+req.url,{method:req.method,headers:req.headers,...(req.method==="POST"?{body:Buffer.concat(chunks)}:{})});
  const out=await handler({request});res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));
 }catch(e){console.error(e);res.writeHead(500);res.end();}});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const http=async(path,body,token,expected,headers={})=>{
  const out=await nativeFetch("http://127.0.0.1:"+server.address().port+path,{method:body===null?"GET":"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{}),...headers},...(body===null?{}:{body:JSON.stringify(body)})});
  const content=await out.text();assert.equal(out.status,expected,path+" "+content);return content?JSON.parse(content):null;
 };
 const checkout=(body,status=200,token=merchant)=>http("/api/commercial",body,token,status);
 const snapshot=()=>http("/api/billing/account?canonical=1",null,merchant,200);
 const event=(id,pay,status=200,eventType="PAYMENT_RECEIVED")=>http("/api/billing/webhook",{id,event:eventType,account:{id:account},payment:{id:pay,status:eventType==="PAYMENT_REFUNDED"?"REFUNDED":"RECEIVED",value:9999}},null,status,{"asaas-access-token":hook});
 const drain=(status=200)=>http("/api/billing/reconcile",{},null,status,{"x-billing-job-token":jobKey});
 const control=(body,status=200,token=adminToken)=>http("/api/control/accounts",body,token,status);
 const choice={action:"quote",items:[{offerId:baseOffer,quantity:1}]};
 delete process.env.ASAAS_PLATFORM_WALLET_ID;
 await checkout(choice,503);
 process.env.ASAAS_PLATFORM_WALLET_ID=wallet;
 await checkout(choice,503);
 assert.equal(transport.posts.subscription,0);
 sql("select billing_private.enable_initial_sale("+[approval,shop,actor,account,"plan.catalog.base",1490,"Synthetic owner approval"].map(q).join(",")+");");
 await checkout(choice,503,outsider);
 const quoted=await checkout(choice);
 assert.equal(quoted.terms.chargeCents,1490);
 const quote=quoted.quote;
 await checkout({action:"accept",quoteId:quote.quoteId,operationId:op,expectedHash:"0".repeat(64),confirmed:true},409);
 const acceptance={action:"accept",quoteId:quote.quoteId,operationId:op,expectedHash:quote.quoteHash,confirmed:true};
 assert.equal((await checkout(acceptance,202)).accepted.operationId,op);
 assert.equal((await checkout(acceptance,202)).accepted.reused,true);
 await http("/api/billing/start",{action:"startContract",slug},merchant,404);
 await checkout({action:"startContract",slug},410);
 await http("/api/billing/account?upgrades=1",null,merchant,400);
 await http("/api/billing/account?personalizedQuote=1",null,merchant,400);

 assert.equal((await checkout({action:"payBundle",operationId:op,billingName:"Fixture Customer",cpfCnpj:"52998224725"})).state,"reconciling");
 sql("select billing_private.revoke_initial_sale("+q(approval)+",'Synthetic revocation');");
 await checkout(choice,503);
 assert.equal((await checkout({action:"recoverBundle",operationId:op})).pix.amountCents,1490);
 transport.subscription().value=19.9;
 assert.equal((await checkout({action:"recoverBundle",operationId:op})).pix,null);
 transport.subscription().value=14.9;
 assert.equal(transport.posts.customer,1);
 assert.equal(sql("select production_sales_approved from billing_private.accounts where environment='production';"),"f");
 assert.equal(transport.posts.subscription,1);
 // This test isolates the durable inbox from the independent reconciliation scanner.
 process.env.BILLING_RECONCILE_ENABLED="false";
 assert.equal((await snapshot()).finance.rights.allowed,false);
 await drain();
 assert.equal(sql("select count(*) from billing_private.jobs where kind='recurrence';"),"0","unpaid initial receipt must not enqueue recurrence");
 transport.payments.get("pay_http_plan").status="RECEIVED";
 await event("evt_canonical_http_paid","pay_http_plan");await event("evt_canonical_http_paid","pay_http_plan");await drain();
 assert.equal(sql("select count(*) from billing_private.jobs where kind='recurrence';"),"0","initial recurring amount already verified; no redundant update");
 const paid=(await snapshot()).finance;assert.equal(paid.rights.allowed,true);assert.equal(paid.currentMonthlyCents,1490);assert.equal(paid.futureMonthlyCents,1490);
 assert.equal(paid.invoices.find(i=>i.payment_id==="pay_http_plan").lines[0].allocatedCents,1490);
 console.log("CANONICAL HTTP PASS quote, canonical payment recovery, verified coverage, duplicate and merchant invoice");
 // Unknown payment of identical amount must not be attributed by amount or arrival.
 transport.payments.set("pay_http_unknown",{id:"pay_http_unknown",subscription:"sub_unknown",customer:"cus_unknown",billingType:"PIX",currency:"BRL",value:14.9,dueDate:transport.payments.get("pay_http_plan").dueDate,status:"RECEIVED"});
 await event("evt_unknown_same_amount","pay_http_unknown");await drain(503);
 assert.equal(sql("select count(*) from commercial_private.operation_payment_bindings where provider_payment_id='pay_http_unknown';"),"0");
 assert.equal((await snapshot()).finance.rights.allowed,true);
 assert.equal(sql("select state from billing_private.jobs where job_key='evt_unknown_same_amount';"),"quarantined");
 // Two new verified reads are necessary to restore rights after a dispute.
 const original=transport.payments.get("pay_http_plan");
 original.status="CHARGEBACK_DISPUTE";await event("evt_disputed","pay_http_plan",200,"PAYMENT_CHARGEBACK_DISPUTE");await drain();
 assert.equal((await snapshot()).finance.rights.allowed,false);
 original.status="RECEIVED";await event("evt_recovery_one","pay_http_plan");await drain();
 assert.equal((await snapshot()).finance.rights.allowed,false);
 await event("evt_recovery_two","pay_http_plan");await drain();
 assert.equal((await snapshot()).finance.rights.allowed,true);
 console.log("CANONICAL HTTP PASS unknown identical amount isolated, dispute two-read recovery, no legacy fallback");
 await checkout({action:"cancelPlan",operationId:cancel,reason:"Fixture cancellation",confirmed:true},409,outsider);
 await checkout({action:"cancelPlan",operationId:cancel,reason:"Fixture cancellation",confirmed:false},400);
 const requested=await checkout({action:"cancelPlan",operationId:cancel,reason:"Fixture cancellation",confirmed:true},202);
 assert.equal(requested.request.effectiveOn,paid.nextDueOn);
 assert.deepEqual(await checkout({action:"cancelPlan",operationId:cancel,reason:"Fixture cancellation",confirmed:true},202),requested);
 transport.subscription().nextDueDate=paid.nextDueOn;
 transport.payments.set("pay_http_future",{id:"pay_http_future",subscription:"sub_http",customer:"cus_http",billingType:"PIX",currency:"BRL",value:14.9,dueDate:paid.nextDueOn,status:"PENDING"});
 process.env.BILLING_CANONICAL_BUNDLE_ENABLED="true";
 await drain(503);assert.equal(transport.deleteCount(),1);
 sql("update billing_private.jobs set next_attempt_at=clock_timestamp() where kind='recurrence' and state='queued';");
 await drain();assert.equal(transport.deleteCount(),1);
 const canceled=(await snapshot()).finance;assert.equal(canceled.cancellation.providerVerified,true);assert.equal(canceled.futureMonthlyCents,0);assert.equal(canceled.rights.allowed,true);
 const late=transport.payments.get("pay_http_future");late.deleted=false;late.status="RECEIVED";
 await event("evt_canonical_http_late","pay_http_future");await drain();
 await event("evt_canonical_http_late_repeat","pay_http_future");await drain();
 assert.equal(sql("select count(*) from commercial_private.coverage where charge_id='pay_http_future';"),"0");
 assert.equal(sql("select non_entitling from commercial_private.operation_payment_bindings where provider_payment_id='pay_http_future';"),"t");
 console.log("CANONICAL HTTP PASS authenticated cancel, future invoice, lost DELETE response, no renewal from late receipt");
 await control({op:"financial_overview"},403,weakAdmin);await control({op:"canonical_invoices",store:shop},403,merchant);
 const overview=(await control({op:"financial_overview"})).finance;
 assert.equal(overview.gross_excluded_renewal_received,1490);
 assert.equal((await control({op:"canonical_invoices",store:shop})).invoices.find(i=>i.payment_id==="pay_http_future").non_entitling,true);
 assert.equal((await control({op:"payment",payment:"pay_http_future"})).payment.value,14.9);
 const refund=await control({op:"refund",payment:"pay_http_future",expectedAmountCents:1490,confirmation:"pay_http_future",reason:"Fixture refund late payment"},202);
 assert.equal(refund.state,"submitted");assert.equal(transport.refundCount(),1);
 await event("evt_canonical_http_refund","pay_http_future",200,"PAYMENT_REFUNDED");await drain();assert.equal((await control({op:"refund_status",payment:"pay_http_future"})).state,"confirmed");
 assert.equal(transport.refundCount(),1);assert.equal((await snapshot()).finance.rights.allowed,true);
 sql("delete from auth.sessions where id="+q(adminSession)+";");
 await control({op:"financial_overview"},403);
 console.log("CANONICAL HTTP PASS Control live MFA, itemized invoices, excluded receipt, exact refund and revocation");
}finally{globalThis.fetch=nativeFetch;if(server)await new Promise(r=>server.close(r));if(vite)await vite.close();}
