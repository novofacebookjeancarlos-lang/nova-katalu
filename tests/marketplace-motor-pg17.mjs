// Real canonical PG17 and the actual engine/SQL ports with a fake provider.
// No remote URL, credentials, payments, advertisements or production data.
import assert from "node:assert/strict";
import {execFile,execFileSync} from "node:child_process";
import {promisify} from "node:util";
import {randomUUID,randomBytes} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {createServer as viteServer} from "vite";
import {literal as q,serviceKey} from "./roberto-http-fixture.mjs";
import {fakeAdapter,order,webhook} from "./fixtures/marketplace-fake.mjs";
import {admitMarketplaceWebhook,runMarketplaceBatch,stockEventKey} from "../src/features/marketplace/engine.server.ts";
import {createMarketplacePorts} from "../src/features/marketplace/postgres-ports.server.ts";
import {MarketplaceFault} from "../src/features/marketplace/contract.ts";
import {runMarketplaceCron} from "../src/features/marketplace/cron-runner.server.ts";

const name=process.argv[2],database="eva_marketplace_http";
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.match(name,/^eva-reconstruction-pg-\d+-\d+$/);
for(const k of ["DATABASE_URL","PGHOST","PGSERVICE","PGPASSWORD","SUPABASE_DB_URL"])assert(!process.env[k]);
const docker=(args,input)=>execFileSync("docker",args,{input,encoding:"utf8",stdio:["pipe","pipe","pipe"],maxBuffer:8*1024*1024}).trim();
const args=(db)=>["exec","-i",name,"psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d",db];
const sync=(db,statement)=>docker(args(db),statement);
assert.equal(docker(["inspect","-f","{{.HostConfig.NetworkMode}}",name]),"none");
assert.equal(sync("eva_fixture","select id from eva_isolated.marker"),"synthetic-only");
assert.equal(sync("eva_fixture","select current_setting('server_version_num')::int between 170000 and 179999"),"t");
docker(["exec",name,"createdb","-U","postgres","-T","eva_fixture",database]);
const sql=statement=>sync(database,statement);
const asyncSql=async statement=>(await promisify(execFile)("docker",[...args(database),"-c",statement],{encoding:"utf8",maxBuffer:8*1024*1024})).stdout.trim();
const ident=s=>{assert.match(s,/^[a-z_][a-z_0-9]*$/);return '"'+s+'"';};
const prefix="set role service_role;set request.jwt.claim.role='service_role';";
const fixtureHost="https://marketplace-fixture.invalid";
const rpcs=new Set(["marketplace_resolve_account","marketplace_admit","marketplace_claim","marketplace_finish","marketplace_reconcile_order","marketplace_stock_key","marketplace_stock_quantity","marketplace_schedule_stock","marketplace_stock_payload","marketplace_finish_stock","marketplace_enqueue_publication","marketplace_publication_payload","marketplace_finish_publication"]);
const fields=new Set(["store_id","provider","environment","provider_user_id","connected_at","encrypted_access","encrypted_refresh","expires_at","refresh_started_at"]);
const writeFields=new Set(["encrypted_access","encrypted_refresh","expires_at","refresh_started_at"]);
const json=(x,status=200)=>Response.json(x,{status});
async function bridge(input,init){
  const req=new Request(input,init),url=new URL(req.url);
  assert.equal(url.origin,fixtureHost);
  assert.equal(req.headers.get("authorization"),"Bearer "+serviceKey);
  try{
    const rpc=url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if(rpc){
      assert(rpcs.has(rpc[1]));
      const params=await req.json(),expr=Object.entries(params).map(([k,v])=>ident(k)+"=>"+q(v)).join(",");
      const hold=rpc[1]==="marketplace_reconcile_order"&&["o1","o2"].includes(params.p_snapshot?.externalOrderId)?";select pg_sleep(0.4);":"";
      return json(JSON.parse(await asyncSql(prefix+"select coalesce(to_jsonb(public."+ident(rpc[1])+"("+expr+"))::text,'null')"+hold+";")));
    }
    assert.equal(url.pathname,"/rest/v1/commerce_connections");
    const cols=(url.searchParams.get("select")??"").split(",").map(k=>{assert(fields.has(k));return ident(k);}).join(",");
    const filters=[];
    for(const [key,value] of url.searchParams){
      if(["select","limit"].includes(key))continue;
      assert(fields.has(key));
      if(value==="is.null")filters.push(ident(key)+" is null");
      else{assert(value.startsWith("eq."));filters.push(ident(key)+"="+q(value.slice(3)));}
    }
    assert(filters.some(x=>x.startsWith('"store_id"='))&&filters.some(x=>x.startsWith('"provider"=')));
    const where=" where "+filters.join(" and ");
    let statement="select "+cols+" from public.commerce_connections"+where;
    if(req.method==="PATCH"){
      const payload=await req.json();
      const set=Object.entries(payload).map(([k,v])=>{assert(writeFields.has(k));return ident(k)+"="+q(v);});
      statement="update public.commerce_connections set "+set.join(",")+where+" returning "+cols;
    }else assert.equal(req.method,"GET");
    const rows=JSON.parse(await asyncSql(prefix+"with changed as ("+statement+") select coalesce(jsonb_agg(to_jsonb(changed)),'[]') from changed;"));
    if(req.headers.get("accept")?.includes("vnd.pgrst.object")){
      if(rows.length!==1)return json({code:"PGRST116",details:"The result contains "+rows.length+" rows",message:"Expected one row"},406);
      return json(rows[0]);
    }
    return json(rows);
  }catch(e){
    const message=String(e.stderr??e.message).match(/MARKETPLACE_[A-Z_]+/)?.[0]??"FIXTURE_SQL_ERROR";
    console.error("marketplace fixture DB",url.pathname,message);
    if(message==="FIXTURE_SQL_ERROR")console.error(String(e.stderr??e.message).slice(0,1500));
    return json({code:"22023",message},400);
  }
}

const db=createClient(fixtureHost,serviceKey,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:bridge}});
const shops=[{actor:randomUUID(),slug:"marketplace-pg-a",accountId:"fixture-seller-a",product:randomUUID(),variant:randomUUID()},
 {actor:randomUUID(),slug:"marketplace-pg-b",accountId:"fixture-seller-b",product:randomUUID(),variant:randomUUID()}];
const f=fakeAdapter();
let vite,refreshes=0;
try{
  process.env.INTEGRATIONS_ENCRYPTION_KEY=randomBytes(32).toString("base64"); // ephemeral synthetic key
  vite=await viteServer({configFile:false,envFile:false,appType:"custom",server:{middlewareMode:true,hmr:false}});
  const {seal,unseal}=await vite.ssrLoadModule("/src/features/commerce/oauth-crypto.server.ts");
  const {getScopedProviderToken}=await vite.ssrLoadModule("/src/features/commerce/provider-token.server.ts");
  sql("update public.platform_billing_environment set environment='sandbox' where singleton;"+
      "insert into billing_private.accounts(environment,account_id,wallet_id) values('sandbox','91000000-0000-4000-8000-000000000071','91000000-0000-4000-8000-000000000072') on conflict do nothing;");
  const account=sql("select account_id::text from billing_private.accounts where environment='sandbox'");
  assert.match(account,/^[a-f0-9-]{36}$/);
  const base=sql("select current_offer_id from commercial_private.offer_availability where service_code='plan.storefront.base'");
  assert.match(base,/^[a-f0-9-]{36}$/);
  for(const s of shops){
    sql("insert into auth.users(id,email,email_confirmed_at) values("+q(s.actor)+","+q(s.slug+"@example.invalid")+",now());");
    s.storeId=sql("select public.commercial_ensure_minimal_store("+q(s.actor)+","+q(s.slug)+");");
    const quote=JSON.parse(sql("select public.commercial_quote_bundle("+q(s.storeId)+","+q(s.actor)+",'sandbox',"+q(account)+","+q([{offerId:base,quantity:1}])+");"));
    const op=randomUUID();
    sql("select public.commercial_accept_bundle("+q(s.storeId)+","+q(s.actor)+",'sandbox',"+q(account)+","+q(quote.quoteId)+","+q(op)+","+q(quote.quoteHash)+");");
    assert.equal(JSON.parse(sql("select public.commercial_start_trial("+q(s.storeId)+","+q(s.actor)+","+q(op)+",true);")).paid,false);
    sql("update public.stores set sales_mode='storefront',onboarding_step=6 where id="+q(s.storeId)+";"+
      "insert into public.commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,expires_at,provider_user_id,environment) values("+[q(s.storeId),"'mercado_livre'",q(seal("old-access",s.storeId,"mercado_livre")),q(seal("old-refresh",s.storeId,"mercado_livre")),"now()-interval '1 hour'",q(s.accountId),"'sandbox'"].join(",")+");"+
      "set request.jwt.claim.sub="+q(s.actor)+";set request.jwt.claim.role='authenticated';"+
      "insert into public.products(id,store_id,name,price_cents,visible) values("+[q(s.product),q(s.storeId),"'Marketplace fixture'",1000,true].join(",")+");"+
      "insert into public.variants(id,store_id,product_id,label,stock,price_cents) values("+[q(s.variant),q(s.storeId),q(s.product),"'Padrão'",1,1000].join(",")+");");
  }
  // SQL uses the real stock/queue authorities. Marketplace entitlement itself
  // remains blocked for ML before M4; only these two isolated test scopes admitted.
  const allowed=async scope=>shops.some(s=>s.storeId===scope.storeId&&s.accountId===scope.accountId)&&scope.environment==="sandbox"&&scope.channel==="mercado_livre";
  const getAccess=scope=>getScopedProviderToken(db,{storeId:scope.storeId,provider:scope.channel,environment:scope.environment,accountId:scope.accountId},async token=>{
    assert.equal(token,"old-refresh");refreshes++;
    return {access_token:"fixture-renewed",refresh_token:"fixture-rotated",expires_in:7200,user_id:scope.accountId};
  });
  const ports=createMarketplacePorts(db,{allowed,getAccess});
  const admit=(seller,event,key,valid=true)=>admitMarketplaceWebhook(f.adapter,ports,"sandbox",webhook(seller,event,key,valid));
  const run=(limit=5)=>runMarketplaceBatch(f.adapter,ports,"sandbox",{limit});
  const [a,b]=shops;
  const stock=s=>Number(sql("select stock from public.variants where id="+q(s.variant)));
  const effectCount=s=>Number(sql("select count(*) from public.commerce_stock_effects where store_id="+q(s.storeId)+" and channel='mercado_livre' and action='sale' and result='applied'"));
  const jobState=event=>sql("select state from public.marketplace_jobs where job_key="+q(event));
  const orderId=(s,key)=>sql("select id from public.orders where store_id="+q(s.storeId)+" and channel='mercado_livre' and external_order_id="+q(key));
  const countOrders=s=>Number(sql("select count(*) from public.orders where store_id="+q(s.storeId)+" and channel='mercado_livre'"));
  assert.equal(await admit(a.accountId,"invalid","bad",false),"invalid");
  assert.equal(await admit("unknown-seller","unknown","bad"),"denied");
  assert.equal(sql("select count(*) from public.marketplace_jobs"),"0");
  // ACL all newly exposed RPCs and both cooldown columns.
  assert.equal(sql("select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'marketplace_%' and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))"),"0");
  assert.equal(sql("select has_column_privilege('authenticated','public.commerce_channels','marketplace_sandbox_retry_at','UPDATE')"),"f");
  const scope={storeId:a.storeId,accountId:a.accountId,channel:"mercado_livre",environment:"sandbox"};
  assert.equal(await getAccess(scope),"fixture-renewed");
  assert.equal(refreshes,1);assert.equal(await getAccess(scope),"fixture-renewed");assert.equal(refreshes,1);
  const encrypted=sql("select encrypted_refresh from public.commerce_connections where store_id="+q(a.storeId)+" and provider='mercado_livre'");
  assert.equal(unseal(encrypted,a.storeId,"mercado_livre"),"fixture-rotated");
  assert.notEqual(encrypted,"fixture-rotated");
  await assert.rejects(getAccess({...scope,accountId:b.accountId}));
  // Complete fake publication: real local intent and real transactional ACK.
  let publishes=0;
  f.adapter.publish=async(_access,active,payload)=>{
    const s=shops.find(x=>x.storeId===active.storeId);assert(s&&s.variant===payload.variantId);
    assert.equal(payload.name,"Marketplace fixture");assert.equal(payload.priceCents,1000);
    assert.equal(payload.initialStock,0);publishes++;
    return {variantId:payload.variantId,requestKey:payload.requestKey,accountId:active.accountId,environment:active.environment,
      externalListingId:"listing-fixture",externalVariantId:"",externalProductId:null,status:"active",confirmedStock:0};
  };
  const publicationRequest=randomUUID();
  assert.equal(await ports.enqueuePublication(scope,a.variant,publicationRequest),"queued");
  assert.equal(await ports.enqueuePublication(scope,a.variant,publicationRequest),"duplicate");
  await assert.rejects(ports.enqueuePublication(scope,b.variant,randomUUID()),{message:"IDENTITY_MISMATCH"});
  assert.equal(await ports.enqueuePublication({...scope,storeId:b.storeId,accountId:b.accountId},b.variant,randomUUID()),"queued");
  assert.equal((await run()).completed,2);assert.equal(publishes,2);
  assert.equal(sql("select count(*) from public.marketplace_listings where status='active' and last_synced_stock=0"),"2");
  assert.equal(stock(a),1);assert.equal(stock(b),1);
  // Real two-worker race: distinct leases, both reach the same tenant mutex
  // in separate PostgreSQL connections. One last-item sale, one quarantine.
  f.snapshots.set("o1",order(a.accountId,"o1"));f.snapshots.set("o2",order(a.accountId,"o2"));
  assert.equal(await admit(a.accountId,"e1","o1"),"queued");
  assert.equal(await admit(a.accountId,"e1","o1"),"duplicate");
  await assert.rejects(admit(a.accountId,"e1","o2"),{message:"IDENTITY_MISMATCH"});
  assert.equal(await admit(a.accountId,"e2","o2"),"queued");
  const leases=await Promise.all([ports.claim("mercado_livre","sandbox"),ports.claim("mercado_livre","sandbox")]);
  assert(leases.every(Boolean));assert.notEqual(leases[0].id,leases[1].id);
  const results=await Promise.all(leases.map(async j=>({j,outcome:await ports.reconcileOrder(j,f.snapshots.get(j.resourceKey))})));
  assert.equal(results.filter(x=>x.outcome==="applied").length,1);
  assert.equal(results.filter(x=>x.outcome==="needs_review").length,1);
  for(const x of results)assert(await ports.finish(x.j,x.outcome==="applied"?{state:"done"}:{state:"quarantined",code:"STOCK_REVIEW"}));
  const winner=results.find(x=>x.outcome==="applied").j.resourceKey;
  const loser=results.find(x=>x.outcome==="needs_review").j.resourceKey;
  assert.equal(stock(a),0);assert.equal(stock(b),1);assert.equal(effectCount(a),1);assert.equal(countOrders(a),2);
  assert.equal(sql("select fulfillment_status from public.orders where id="+q(orderId(a,loser))),"blocked");
  assert.equal(sql("select count(*) from public.commerce_order_listings where store_id="+q(a.storeId)),"2");
  await admit(a.accountId,"winner-replay",winner);assert.equal((await run()).completed,1);
  assert.equal(effectCount(a),1);assert.equal(countOrders(a),2);
  // Scope mismatch must not change the other store. Invalid signature was
  // rejected before admission. Resource mismatch cannot import another order.
  f.snapshots.set("foreign",order(b.accountId,"foreign"));
  await admit(a.accountId,"cross","foreign");await run();
  assert.equal(jobState("cross"),"quarantined");assert.equal(stock(b),1);assert.equal(countOrders(b),0);
  // Expired lease + lost response recovery: commit a sale in B, let lease expire,
  // retry from another worker and prove no duplicate physical or order effect.
  f.snapshots.set("b-order",order(b.accountId,"b-order"));await admit(b.accountId,"lost","b-order");
  const old=await ports.claim("mercado_livre","sandbox");assert(old);
  await getAccess(old.scope);
  assert.equal(await ports.reconcileOrder(old,f.snapshots.get("b-order")),"applied");
  sql("update public.marketplace_jobs set lease_until=clock_timestamp()-interval '1 second' where id="+q(old.id));
  assert.equal(await ports.finish(old,{state:"done"}),false);
  const renewed=await ports.claim("mercado_livre","sandbox");assert(renewed&&renewed.id===old.id&&renewed.leaseId!==old.leaseId);
  assert.equal(await ports.reconcileOrder(renewed,f.snapshots.get("b-order")),"already_applied");
  assert(await ports.finish(renewed,{state:"done"}));assert.equal(effectCount(b),1);assert.equal(stock(b),0);
  // Provider 429 pauses the same channel+environment; a later job remains unclaimed.
  f.snapshots.set("rate-order",order(a.accountId,"rate-order","observe"));
  f.snapshots.set("next-order",order(a.accountId,"next-order","observe"));
  f.failures.set("rate-order",new MarketplaceFault("RATE_LIMIT",120));
  await admit(a.accountId,"rate","rate-order");
  // deterministic order, irrespective of UUID ordering
  sql("update public.marketplace_jobs set next_attempt_at=clock_timestamp()-interval '1 second' where job_key='rate'");
  await admit(a.accountId,"after-rate","next-order");assert.equal((await run()).claimed,1);
  assert.equal(jobState("rate"),"retry");assert.equal(jobState("after-rate"),"queued");
  assert.equal((await run()).claimed,0);
  assert.equal(sql("select attempts from public.marketplace_jobs where job_key='after-rate'"),"0");
  sql("update public.commerce_channels set marketplace_sandbox_retry_at=clock_timestamp()-interval '1 second' where code='mercado_livre';update public.marketplace_jobs set next_attempt_at=clock_timestamp()-interval '1 second' where job_key='rate'");
  assert.equal((await run()).completed,2);
  // Cancellation never credits physical stock; local inspection is mandatory.
  f.snapshots.set(winner,order(a.accountId,winner,"canceled"));await admit(a.accountId,"cancel",winner);await run();
  assert.equal(stock(a),0);assert.equal(sql("select status from public.orders where id="+q(orderId(a,winner))),"canceled");
  const ret=randomUUID(),id=orderId(a,winner);
  f.snapshots.set(winner,order(a.accountId,winner,"return_inspected",ret));await admit(a.accountId,"uninspected",winner);await run();
  assert.equal(jobState("uninspected"),"quarantined");assert.equal(stock(a),0);
  sql("insert into public.storefront_return_cases(id,store_id,order_id,state,inspected_at) values("+[q(ret),q(a.storeId),q(id),"'inspected'","now()"].join(",")+");"+
    "insert into public.storefront_return_items(return_id,store_id,order_id,variant_id,requested_quantity,received_quantity,restock_approved_quantity,condition) values("+[q(ret),q(a.storeId),q(id),q(a.variant),1,1,1,"'resellable'"].join(",")+");");
  await admit(a.accountId,"return",winner);assert.equal((await run()).completed,1);assert.equal(stock(a),1);
  await admit(a.accountId,"return-replay",winner);assert.equal((await run()).completed,1);assert.equal(stock(a),1);
  assert.equal(sql("select count(*) from public.commerce_stock_effects where store_id="+q(a.storeId)+" and channel='mercado_livre' and action='return' and result='applied'"),"1");
  // Expired ambiguous write cannot be claimed again.
  sql("insert into public.marketplace_jobs(store_id,channel,environment,channel_account_id,kind,job_key,resource_key,state,attempts,lease_id,lease_until) values("+[q(a.storeId),"'mercado_livre'","'sandbox'",q(a.accountId),"'publish'","'uncertain-write'","'listing-fixture'","'processing'",1,q(randomUUID()),"clock_timestamp()-interval '1 second'"].join(",")+");");
  assert.equal(await ports.claim("mercado_livre","sandbox"),null);
  assert.equal(jobState("uncertain-write"),"quarantined");
  assert.equal(sql("select last_error_code from public.marketplace_jobs where job_key='uncertain-write'"),"AMBIGUOUS_WRITE");
  // Stock scheduler, real projection from sole authority, version and fenced ACK.
  const remote=new Map(),calls=[];
  f.adapter.setStock=async(_access,active,projection)=>{
    assert(shops.some(s=>s.storeId===active.storeId&&s.accountId===active.accountId));
    calls.push({listingId:projection.listingId,quantity:projection.quantity});
    remote.set(projection.listingId,projection.quantity);
  };
  const firstListing=sql("select id from public.marketplace_listings where store_id="+q(a.storeId)+" and external_listing_id='listing-fixture'");
  const secondListing=randomUUID();
  sql("update public.marketplace_listings set safety_margin=1 where id="+q(firstListing)+";"+
    "insert into public.marketplace_listings(id,store_id,channel,environment,channel_account_id,variant_id,external_listing_id,status) values("+[q(secondListing),q(a.storeId),"'mercado_livre'","'sandbox'",q(a.accountId),q(a.variant),"'listing-second'","'active'"].join(",")+");");
  const addStock=(delta,key)=>sql("select public.commerce_apply_stock_operation("+[q(a.storeId),"'mercado_livre'",q(key),"'receive'",q([{variant_id:a.variant,quantity:delta}])].join(",")+");");
  assert.equal(addStock(5,"fixture:inventory:receive1"),"applied");assert.equal(stock(a),6);
  assert.equal(sql("select public.marketplace_stock_quantity("+q(firstListing)+")"),"2");
  assert.equal(sql("select public.marketplace_stock_quantity("+q(secondListing)+")"),"3");
  // Disabled registry/sandbox entries do not even call a DB port.
  const before=Number(sql("select count(*) from public.marketplace_jobs"));
  assert.equal((await runMarketplaceCron([{adapter:f.adapter,ports,enabled:true,sandboxReady:false}])).claimed,0);
  assert.equal(Number(sql("select count(*) from public.marketplace_jobs")),before);
  const cr=await runMarketplaceCron([{adapter:f.adapter,ports,enabled:true,sandboxReady:true}],{maxJobs:1});
  assert.equal(cr.scheduled,3);assert.equal(cr.claimed,1);assert.equal(cr.completed,1);
  assert.equal(await ports.scheduleStock("mercado_livre","sandbox",5),0);
  assert.equal((await run()).completed,2);
  assert.equal(remote.get(firstListing),2);assert.equal(remote.get(secondListing),3);
  assert.equal(sql("select last_synced_stock from public.marketplace_listings where id="+q(firstListing)),"2");
  assert.equal(stock(a),6);assert.equal(stock(b),0);
  // Two changes between scan and dispatch: obsolete versions never sent.
  assert.equal(addStock(2,"fixture:inventory:receive2"),"applied");
  sql("update public.marketplace_listings set stock_checked_at=clock_timestamp()-interval '2 minutes'");
  assert.equal(await ports.scheduleStock("mercado_livre","sandbox",5),2);
  assert.equal(addStock(2,"fixture:inventory:receive3"),"applied");
  calls.length=0;assert.equal((await run()).completed,4);
  assert.equal(calls.length,2);assert.equal(remote.get(firstListing),4);assert.equal(remote.get(secondListing),5);
  assert.equal(stock(a),10);
  assert.equal(sql("select count(*) from public.marketplace_jobs where kind='stock' and state='done'"),"7");
  const key=stockEventKey(scope,winner,"sale");
  assert.equal(sql("select public.marketplace_stock_key("+[q(scope.channel),q(scope.environment),q(scope.accountId),q(winner),"'sale'"].join(",")+")"),key);
  // Unknown write earlier uses a different resource. A lost stock ACK must
  // prevent every later write on that listing until operator reconciliation.
  assert.equal(addStock(2,"fixture:inventory:receive4"),"applied");
  sql("update public.marketplace_listings set stock_checked_at=clock_timestamp()-interval '2 minutes'");
  assert.equal(await ports.scheduleStock("mercado_livre","sandbox",5),2);
  const write=await ports.claim("mercado_livre","sandbox");assert(write&&write.kind==="stock");
  const projection=await ports.stockPayload(write);assert(projection);
  await f.adapter.setStock("fixture-renewed",write.scope,projection);
  sql("update public.marketplace_jobs set lease_until=clock_timestamp()-interval '1 second' where id="+q(write.id));
  assert.equal(await ports.finish(write,{state:"done",stockAck:{listingId:projection.listingId,version:projection.version,quantity:projection.quantity}}),false);
  const drain=await run();assert.equal(drain.completed,1);
  assert.equal(sql("select state from public.marketplace_jobs where id="+q(write.id)),"quarantined");
  assert.equal(sql("select last_error_code from public.marketplace_jobs where id="+q(write.id)),"AMBIGUOUS_WRITE");
  assert.equal(addStock(2,"fixture:inventory:receive5"),"applied");
  sql("update public.marketplace_listings set stock_checked_at=clock_timestamp()-interval '2 minutes'");
  assert.equal(await ports.scheduleStock("mercado_livre","sandbox",5),1);
  assert.equal((await run()).completed,1);
  assert.equal(stock(a),14);
  console.log("MARKETPLACE PG17 PASS: real fenced queue, token CAS, duplicate/collision, two concurrent sales, tenant isolation, lost response, 429, cancellation/inspected return, expired write quarantine, fake publication, projected stock, superseded revision, fenced ACK and disabled cron; fake provider only");
}finally{
  if(vite)await vite.close();
  delete process.env.INTEGRATIONS_ENCRYPTION_KEY;
}
