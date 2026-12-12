// Real checkout handlers + service-role SQL over isolated PostgreSQL 17.
// OAuth and Mercado Pago HTTP are synthetic. No external network or real payment.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomUUID,randomBytes,createHmac} from "node:crypto";
import {createServer as viteServer} from "vite";
import {literal as q,serviceKey} from "./roberto-http-fixture.mjs";
const name=process.argv[2],database="eva_mp_http";
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.match(name,/^eva-reconstruction-pg-\d+-\d+$/);
for(const k of ["DATABASE_URL","PGHOST","PGSERVICE","PGPASSWORD","SUPABASE_DB_URL"])assert(!process.env[k]);
const docker=(args,input)=>execFileSync("docker",args,{input,encoding:"utf8",stdio:["pipe","pipe","pipe"],maxBuffer:8*1024*1024}).trim();
const query=(db,s)=>docker(["exec","-i",name,"psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d",db],s);
assert.equal(docker(["inspect","-f","{{.HostConfig.NetworkMode}}",name]),"none");
assert.equal(query("eva_fixture","select id from eva_isolated.marker"),"synthetic-only");
assert.equal(query("eva_fixture","select current_setting('server_version_num')::int between 170000 and 179999"),"t");
docker(["exec",name,"createdb","-U","postgres","-T","eva_fixture",database]);
const sql=s=>query(database,s);
const ident=s=>{assert.match(s,/^[a-z_][a-z_0-9]*$/);return '"'+s+'"';};
const json=(v,status=200)=>Response.json(v,{status});
const prefix="set role service_role;set request.jwt.claim.role='service_role';";
const tables=new Set(["stores","variants","products","storefront_shipping_products","storefront_checkout_runtime","commerce_connections","storefront_shipping_quotes","orders","storefront_payment_attempts","storefront_mp_accounts"]);
const writable=new Set(["storefront_shipping_quotes","storefront_payment_attempts","orders"]);
const rpcs=new Set(["commercial_operational_access","consume_storefront_rate_limit","storefront_coupon_discount","start_storefront_checkout_coupon","claim_storefront_pix","record_control_outcome","storefront_mp_schema_marker","storefront_mp_enqueue","storefront_mp_claim","storefront_mp_bind_payment","storefront_mp_record_unmatched","storefront_mp_apply_verified","storefront_mp_finish"]);
const payments=new Map(),posts=new Map(),reads=[];
const secrets={hook:"synthetic-mp-hook-000000000000000000",job:"synthetic-mp-drain-00000000000000000"};
const shops=[{actor:randomUUID(),slug:"eva-mp-checkout-a",merchant:"90123451",product:randomUUID(),variant:randomUUID(),token:"synthetic-merchant-a"},{actor:randomUUID(),slug:"eva-mp-checkout-b",merchant:"90123452",product:randomUUID(),variant:randomUUID(),token:"synthetic-merchant-b"}];
let nextId=81000001;
function sqlRest(req,u,table,body){
 assert(tables.has(table),"unexpected table "+table);
 const cols=(u.searchParams.get("select")??"*").split(",").map(x=>x==="*"?"*":ident(x)).join(",");
 const filters=[];
 for(const [key,value] of u.searchParams){
  if(["select","limit","on_conflict","columns"].includes(key))continue;
  if(value==="is.null")filters.push(ident(key)+" is null");
  else if(value.startsWith("eq."))filters.push(ident(key)+"="+q(value.slice(3)));
  else if(value.startsWith("in.(")&&value.endsWith(")")){
   const v=value.slice(4,-1).split(",");assert(v.every(x=>/^[a-f0-9-]{36}$/i.test(x)));
   filters.push(ident(key)+" in ("+v.map(q).join(",")+")");
  }else throw Error("unsupported REST filter "+key);
 }
 const where=filters.length?" where "+filters.join(" and "):"";
 const limit=u.searchParams.has("limit")?" limit "+String(Number(u.searchParams.get("limit"))):"";
 let statement="select "+cols+" from public."+ident(table)+where+limit;
 if(req.method==="POST"){
  assert(writable.has(table)&&table!=="orders");
  const rows=Array.isArray(body)?body:[body];assert(rows.length>0);
  const declared=u.searchParams.get("columns");
  const keys=Object.keys(rows[0]);if(declared)assert.deepEqual(new Set(declared.split(",").map(x=>x.replace(/^"|"$/g,""))),new Set(keys));assert(keys.length&&rows.every(x=>JSON.stringify(Object.keys(x))===JSON.stringify(keys)));
  const target=(u.searchParams.get("on_conflict")??"").split(",").map(ident).join(",");
  assert(req.headers.get("prefer")?.includes("resolution=ignore-duplicates"));
  statement="insert into public."+ident(table)+"("+keys.map(ident).join(",")+") values "+rows.map(x=>"("+keys.map(k=>q(x[k])).join(",")+")").join(",")+" on conflict("+target+") do nothing returning "+cols;
 }else if(req.method==="PATCH"){
  assert(writable.has(table)&&filters.length>0);
  const entries=Object.entries(body);assert(entries.length);
  statement="update public."+ident(table)+" set "+entries.map(([k,v])=>ident(k)+"="+q(v)).join(",")+where+" returning "+cols;
 }else assert.equal(req.method,"GET");
 const result=JSON.parse(sql(prefix+"with changed as ("+statement+") select coalesce(jsonb_agg(to_jsonb(changed)),'[]') from changed;"));
 if(req.method!=="GET"&&!req.headers.get("prefer")?.includes("return=representation"))
  return new Response(null,{status:req.method==="POST"?201:204});
 if(req.headers.get("accept")?.includes("vnd.pgrst.object")){
  if(result.length!==1)return json({code:"PGRST116",details:"The result contains "+result.length+" rows",message:"Expected one row"},406);
  return json(result[0]);
 }
 return json(result);
}
async function provider(req,u){
 const seller=shops.find(x=>req.headers.get("authorization")==="Bearer "+x.token);
 assert(seller,"unrecognized merchant credential");
 if(req.method==="POST"&&u.pathname==="/v1/payments"){
  const p=await req.json(),idempotency=req.headers.get("x-idempotency-key");
  assert.equal(idempotency,p.external_reference+"-pix");
  assert.equal(p.transaction_amount,38);
  assert.equal(p.payment_method_id,"pix");
  assert.equal(sql("select store_id from public.orders where id="+q(p.external_reference)),seller.id);
  assert(!posts.has(idempotency),"duplicate payment POST");
  posts.set(idempotency,1);
  const id=String(nextId++);
  const payment={id,external_reference:p.external_reference,collector_id:seller.merchant,currency_id:"BRL",live_mode:false,transaction_amount:p.transaction_amount,payment_method_id:"pix",payment_type_id:"bank_transfer",status:"pending",date_last_updated:new Date(Date.now()-10000).toISOString(),date_of_expiration:p.date_of_expiration,point_of_interaction:{transaction_data:{qr_code:"000201syntheticfixture00000000",qr_code_base64:"iVBORw0KGgoAAAA="}}};
  payments.set(id,payment);return json(payment);
 }
 const m=u.pathname.match(/^\/v1\/payments\/(\d+)$/);
 if(req.method==="GET"&&m){
  reads.push({merchant:seller.merchant,payment:m[1]});
  const p=payments.get(m[1]);
  return p&&p.collector_id===seller.merchant?json(p):json({message:"not found"},404);
 }
 throw Error("unexpected synthetic provider request "+req.method+" "+u.pathname);
}
const nativeFetch=globalThis.fetch;
let vite;
try{
 Object.assign(process.env,{
  SUPABASE_URL:"https://mp-fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:serviceKey,
  VITE_SUPABASE_URL:"https://mp-fixture.invalid",VITE_SUPABASE_PUBLISHABLE_KEY:"fixture-public-key",
  PUBLIC_APP_URL:"https://checkout-fixture.invalid",MP_MODE:"sandbox",ASAAS_MODE:"sandbox",
  ENABLE_COMMERCE_OAUTH:"true",STOREFRONT_CHECKOUT_ENABLED:"true",STOREFRONT_TRANSPARENT_PIX_ENABLED:"true",
  STOREFRONT_RATE_SECRET:"synthetic-rate-limit-secret-000000000",MP_WEBHOOK_SECRET:secrets.hook,
  MP_RECONCILE_JOB_SECRET:secrets.job,MP_DURABLE_DRAIN_ENABLED:"true",
  INTEGRATIONS_ENCRYPTION_KEY:randomBytes(32).toString("base64"),ME_FULFILLMENT_ENABLED:"false"
 });
 globalThis.fetch=async(input,init)=>{
  const req=new Request(input,init),u=new URL(req.url);
  if(u.origin==="https://api.mercadopago.com")return provider(req,u);
  assert.equal(u.origin,"https://mp-fixture.invalid","external network forbidden");
  assert.equal(req.headers.get("authorization"),"Bearer "+serviceKey);
  try{
   const rpc=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_][a-z_0-9]*)$/);
   if(rpc){
    assert(rpcs.has(rpc[1]),"unexpected RPC "+rpc[1]);
    const args=await req.json(),expr=Object.entries(args).map(([k,v])=>ident(k)+"=>"+q(v)).join(",");
    const call="public."+ident(rpc[1])+"("+expr+")";
    const statement=rpc[1]==="storefront_mp_claim"?"select coalesce(jsonb_agg(to_jsonb(x)),'[]') from "+call+" x;":"select coalesce(to_jsonb("+call+")::text,'null');";
    return json(JSON.parse(sql(prefix+statement)));
   }
   const table=u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);assert(table);
   return sqlRest(req,u,table[1],req.method==="GET"?null:await req.json());
  }catch(e){console.error("MP fixture REST",u.pathname,String(e.stderr??e.message));return json({code:"FIXTURE_SQL",message:"fixture SQL operation failed"},400);}
 };
 vite=await viteServer({configFile:false,envFile:false,appType:"custom",server:{middlewareMode:true,hmr:false}});
 const {seal}=await vite.ssrLoadModule("/src/features/commerce/oauth-crypto.server.ts");
 const {handleShippingQuote}=await vite.ssrLoadModule("/src/features/storefront-checkout/quote-flow.server.ts");
 const {handleStorefrontCheckout,handleEmbeddedPixStatus}=await vite.ssrLoadModule("/src/features/storefront-checkout/checkout-flow.server.ts");
 const {handleMpWebhook}=await vite.ssrLoadModule("/src/features/storefront-checkout/mp-webhook.server.ts");
 const {handleMpProcess}=await vite.ssrLoadModule("/src/features/storefront-checkout/mp-process.server.ts");
 // Dedicated cloned fixture. Preserve any earlier scenarios in the original DB.
 sql("update public.storefront_mp_inbox set state='quarantined',lease_token=null,lease_until=null,finished_at=now() where state in ('queued','retry','processing','waiting_authorization');"+
     "update public.platform_billing_environment set environment='sandbox' where singleton;"+
     "update public.storefront_checkout_runtime set enabled=true,environment='sandbox' where singleton;"+
     "insert into billing_private.accounts(environment,account_id,wallet_id) values('sandbox','91000000-0000-4000-8000-000000000041','91000000-0000-4000-8000-000000000042') on conflict do nothing;");
 const account=sql("select account_id::text from billing_private.accounts where environment='sandbox'");
 assert.match(account,/^[a-f0-9-]{36}$/);
 const base=sql("select current_offer_id from commercial_private.offer_availability where service_code='plan.storefront.base'");assert.match(base,/^[a-f0-9-]{36}$/);
 for(const s of shops){
  sql("insert into auth.users(id,email,email_confirmed_at) values("+q(s.actor)+","+q(s.slug+"@example.invalid")+",now());");
  s.id=sql("select public.commercial_ensure_minimal_store("+q(s.actor)+","+q(s.slug)+");");
  const quote=JSON.parse(sql("select public.commercial_quote_bundle("+q(s.id)+","+q(s.actor)+",'sandbox',"+q(account)+","+q([{offerId:base,quantity:1}])+");"));
  const op=randomUUID();
  sql("select public.commercial_accept_bundle("+q(s.id)+","+q(s.actor)+",'sandbox',"+q(account)+","+q(quote.quoteId)+","+q(op)+","+q(quote.quoteHash)+");");
  const trial=JSON.parse(sql("select public.commercial_start_trial("+q(s.id)+","+q(s.actor)+","+q(op)+",true);"));
  assert.equal(trial.paid,false);
  sql("update public.stores set sales_mode='storefront',published="+q({settings:{allowPickup:true,installments:1}})+",onboarding_step=6 where id="+q(s.id)+";"+
   "insert into public.commerce_connections(store_id,provider,encrypted_access,encrypted_refresh,expires_at,provider_user_id,environment) values("+[q(s.id),"'mercadopago'",q(seal(s.token,s.id,"mercadopago")),q(seal("synthetic-refresh",s.id,"mercadopago")),"now()+interval '1 hour'",q(s.merchant),"'sandbox'"].join(",")+");"+
   "set request.jwt.claim.sub="+q(s.actor)+";set request.jwt.claim.role='authenticated';"+
   "insert into public.products(id,store_id,name,price_cents,visible) values("+[q(s.product),q(s.id),"'Synthetic product'",1900,true].join(",")+");"+
   "insert into public.variants(id,store_id,product_id,label,stock,price_cents) values("+[q(s.variant),q(s.id),q(s.product),"'Padrão'",10,1900].join(",")+");");
  assert.equal(JSON.parse(sql(prefix+"select public.commercial_operational_access("+q(s.id)+",'storefront.checkout');")).allowed,true);
 }
 const send=(fn,path,body,headers={})=>fn(new Request("https://checkout-fixture.invalid"+path,{method:body===null?"GET":"POST",headers:{"content-type":"application/json","cf-connecting-ip":"192.0.2.10",...headers},...(body===null?{}:{body:JSON.stringify(body)})}));
 const checked=async(response,expected)=>{const r=await response;const raw=await r.text();assert.equal(r.status,expected,raw);return raw?JSON.parse(raw):null;};
 const makeQuote=async(s,variant=s.variant)=>{
  const requestKey=randomUUID(),basket=[{variant_id:variant,quantity:2}];
  const body={slug:s.slug,requestKey,destinationCep:"74000000",basket};
  const got=await checked(send(handleShippingQuote,"/api/storefront/quote",body),200);
  assert.equal(got.productTotalCents,3800);
  const pickup=got.quotes.find(x=>x.kind==="pickup");assert(pickup);
  return {slug:s.slug,requestKey,basket,quoteId:pickup.id,buyerName:"Fixture buyer",buyerEmail:"buyer@example.invalid",buyerPhone:"62999999999",pixDocument:{type:"CPF",number:"00000000000"}};
 };
 const start=body=>send(handleStorefrontCheckout,"/api/storefront/checkout",body);
 const stock=s=>Number(sql("select stock from public.variants where id="+q(s.variant)));
 const state=id=>sql("select payment_status from public.orders where id="+q(id));
 const hold=(id,column)=>Number(sql("select count(*) from public.storefront_stock_reservations where order_id="+q(id)+" and "+column));
 const event=(s,paymentId,requestId=randomUUID(),valid=true)=>{
  const ts=String(Date.now()),signature=createHmac("sha256",secrets.hook).update("id:"+paymentId+";request-id:"+requestId+";ts:"+ts+";").digest("hex");
  return send(handleMpWebhook,"/api/storefront/mp-webhook?data.id="+paymentId,{type:"payment",data:{id:paymentId},user_id:s.merchant,live_mode:false},{"x-request-id":requestId,"x-signature":"ts="+ts+",v1="+(valid?signature:"0".repeat(64))});
 };
 const drain=()=>checked(send(handleMpProcess,"/api/storefront/mp-process",{},{"x-mp-reconcile-secret":secrets.job}),200);
 const revise=(id,status,extra={})=>{const p=payments.get(id);Object.assign(p,extra,{status,date_last_updated:new Date(Date.parse(p.date_last_updated)+1000).toISOString()});};
 const [a,b]=shops;
 const body=await makeQuote(a);
 await checked(start({...body,totalCents:1}),400);
 await checked(start({...body,basket:[{variant_id:a.variant,quantity:1}]}),409);
 assert.equal((await start({...body,slug:b.slug})).status,503);
 assert.equal(posts.size,0);
 const first=await checked(start(body),200),id=first.orderId,payment=first.pix.paymentId;
 assert.equal(first.totalCents,3800);
 assert.equal((await checked(start(body),200)).orderId,id);
 assert.equal(posts.size,1);assert.equal(hold(id,"consumed_at is null and released_at is null"),1);assert.equal(stock(a),10);
 assert.equal(state(id),"pending");
 await checked(event(a,payment,randomUUID(),false),401);
 assert.equal(state(id),"pending");
 revise(payment,"approved",{transaction_amount:1});
 await checked(event(a,payment),200);assert.equal((await drain()).quarantined,1);
 assert.equal(state(id),"pending");assert.equal(stock(a),10);
 revise(payment,"approved",{transaction_amount:38});
 const delivery=randomUUID();
 await checked(event(a,payment,delivery),200);await checked(event(a,payment,delivery),200);
 assert.equal((await drain()).done,1);
 assert.equal(state(id),"paid");assert.equal(stock(a),8);assert.equal(hold(id,"consumed_at is not null"),1);
 await checked(event(a,payment),200);await drain();
 assert.equal(stock(a),8);
 assert.equal(sql("select count(*) from public.commerce_stock_effects where store_id="+q(a.id)+" and order_id="+q(id)+" and action='sale' and result='applied'"),"1");
 assert.equal((await checked(send(handleEmbeddedPixStatus,"/api/storefront/checkout?slug="+a.slug,null,{"x-checkout-key":body.requestKey}),200)).status,"paid");
 await checked(send(handleEmbeddedPixStatus,"/api/storefront/checkout?slug="+b.slug,null,{"x-checkout-key":body.requestKey}),404);
 // A validly signed hint for a different seller must not attach to this order.
 const forged=String(nextId++);payments.set(forged,{...payments.get(payment),id:forged,collector_id:b.merchant});
 await checked(event(b,forged),200);assert.equal((await drain()).quarantined,1);
 assert.equal(stock(b),10);assert.equal(state(id),"paid");
 assert.equal(sql("select count(*) from public.storefront_mp_verified_links where payment_id="+q(forged)),"0");
 revise(payment,"refunded",{refunds:[{id:"synthetic-refund-1",amount:38,status:"approved"}]});
 await checked(event(a,payment),200);await drain();assert.equal(state(id),"refunded");
 assert.equal(stock(a),8,"financial refund cannot imply physical return");
 assert.equal(sql("select count(*) from public.storefront_refund_events where order_id="+q(id)+" and provider_status='approved'"),"1");
 await checked(event(a,payment),200);await drain();assert.equal(stock(a),8);
 const second=await checked(start(await makeQuote(a)),200),failed=second.pix.paymentId;
 assert.equal(hold(second.orderId,"released_at is null and consumed_at is null"),1);
 revise(failed,"cancelled");await checked(event(a,failed),200);await drain();
 assert.equal(state(second.orderId),"failed");assert.equal(hold(second.orderId,"released_at is not null"),1);assert.equal(stock(a),8);
 const third=await checked(start(await makeQuote(a)),200);
 revise(third.pix.paymentId,"rejected");await checked(event(a,third.pix.paymentId),200);await drain();
 assert.equal(state(third.orderId),"failed");assert.equal(hold(third.orderId,"released_at is not null"),1);
 assert.equal(posts.size,3);assert(reads.some(x=>x.merchant===a.merchant&&x.payment===payment));
 assert.equal(stock(b),10);assert.equal(stock(a),8);
 console.log("MP_CHECKOUT PASS real checkout/quote/status/webhook/drain handlers; PG17 rights, amount, idempotency, holds, settlement, duplicate delivery, cancellation/rejection, refund without restock, tenant isolation; provider HTTP synthetic only");
}finally{
 globalThis.fetch=nativeFetch;
 if(vite)await vite.close();
 docker(["exec",name,"dropdb","-U","postgres","--if-exists",database]);
}
