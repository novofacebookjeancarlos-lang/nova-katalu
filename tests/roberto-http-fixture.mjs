// Test-only HTTP transport bridge. Real PG17 RPCs; no hosted Supabase or Asaas.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";

export const account="91000000-0000-4000-8000-000000000001";
export const wallet="91000000-0000-4000-8000-000000000002";
export const admin="10000000-0000-4000-8000-000000000003";
export const adminSession="60000000-0000-4000-8000-000000000003";
export const actor=randomUUID(), shop=randomUUID(), session=randomUUID();
export const serviceKey="fixture-service-key-only";
const ident=s=>{assert.match(s,/^[a-z_][a-z0-9_]*$/);return '"'+s+'"';};
export const literal=x=>x===null?"NULL":typeof x==="boolean"?(x?"true":"false"):typeof x==="number"?(assert(Number.isFinite(x)),String(x)):"'"+(typeof x==="string"?x:JSON.stringify(x)).replaceAll("'","''")+"'";
const json=(x,status=200)=>Response.json(x,{status});
const tableNames=new Set(["platform_billing_environment","stores","subscriptions","ai_topups","billing_charges"]);
const writeFields=new Set(["customer_ref","customer_creating_since","provider_id","creating_since","attempted_at"]);
const rpcNames=new Set(["billing_inbox_release_marker","billing_single_admission_ready","billing_durable_release_marker","billing_commercial_release_marker","billing_account_matches","billing_enqueue_asaas","billing_admit_asaas","billing_request_observation","billing_claim_job","billing_apply_fenced_payment","billing_finish_job","billing_pause_provider","commercial_accept_quote","commercial_read_operation","billing_quote_target","control_account_allowed","control_verified_admin_session","billing_control_request_observation","record_control_outcome","billing_canonical_lifecycle_ready","billing_bundle_target","billing_trial_bundle_target","billing_claim_initial_bundle","billing_initial_sale_allowed","billing_claim_bundle_pix","billing_price_bundle","commercial_quote_details","commercial_request_cancellation","billing_merchant_snapshot","billing_recurrence_target","billing_complete_recurrence","billing_complete_plan_cancellation","billing_canonical_invoices","billing_finance_overview_v3","billing_control_payment_identity","control_refund_state","control_refund_reserve_verified","control_refund_update_verified","billing_control_refund_applied","commercial_quote_bundle","commercial_accept_bundle","commercial_catalog","commercial_access_snapshot","commercial_trial_checkout_state","commercial_start_scheduled_trial","commercial_cancel_trial_billing","billing_claim_due_trials","commercial_ensure_minimal_store","commercial_control_catalog_verified"]);
const tokens=new Map();
export function tokenFor(sub,session_id,aal){
 const claims={sub,session_id,aal,exp:Math.floor(Date.now()/1000)+1800};
 const token=Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")+"."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".fixture";
 tokens.set(token,claims);return token;
}
export function database(name,cloneName="roberto_http"){
 assert(["roberto_http","roberto_trial_http"].includes(cloneName));
 assert.equal(process.env.GITHUB_ACTIONS,"true");
 assert.match(name,/^(?:eva-integrated-pg|roberto-canonical|eva-reconstruction-pg)-[0-9]+-[0-9]+$/);
 for(const key of ["DATABASE_URL","PGHOST","SUPABASE_DB_URL"])assert(!process.env[key]);
 const docker=(args,input)=>execFileSync("docker",args,{input,encoding:"utf8",stdio:["pipe","pipe","pipe"]}).trim();
 const query=(db,sql)=>docker(["exec","-i",name,"psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d",db],sql);
 assert.equal(docker(["inspect","-f","{{.HostConfig.NetworkMode}}",name]),"none");
 assert.equal(query("eva_fixture","select id from eva_isolated.marker;"),"synthetic-only");
 assert.equal(query("eva_fixture","select current_setting('server_version_num')::int between 170000 and 179999;"),"t");
 docker(["exec",name,"createdb","-U","postgres","-T","eva_fixture",cloneName]);
 return sql=>query(cloneName,sql);
}
function rolePrefix(claims){
 if(!claims)return "set role service_role;";
 return "set role authenticated;"+Object.entries(claims).map(([k,v])=>"set request.jwt.claim."+ident(k)+"="+literal(String(v))+";").join("");
}
function restRows(sql,req,u,table,prefix,body){
 assert(tableNames.has(table));
 const columns=(u.searchParams.get("select")??"*").split(",").map(x=>x==="*"?"*":ident(x)).join(",");
 const filters=[];
 for(const [key,value] of u.searchParams){
  if(["select","limit"].includes(key))continue;
  if(value==="is.null")filters.push(ident(key)+" is null");
  else {assert(value.startsWith("eq."),"unsupported fixture filter "+key);filters.push(ident(key)+"="+literal(value.slice(3)));}
 }
 const where=filters.length?" where "+filters.join(" and "):"";
 const limit=u.searchParams.has("limit")?" limit "+String(Number(u.searchParams.get("limit"))):"";
 let query="select "+columns+" from public."+ident(table)+where+limit;
 if(req.method==="PATCH"){
  assert.equal(prefix,"set role service_role;");
  const assignments=Object.entries(body).map(([k,v])=>{assert(writeFields.has(k));return ident(k)+"="+literal(v);});
  assert(filters.length>0&&assignments.length>0);
  query="update public."+ident(table)+" set "+assignments.join(",")+where+" returning "+columns;
 }else assert.equal(req.method,"GET");
 const rows=JSON.parse(sql(prefix+"with changed as ("+query+") select coalesce(jsonb_agg(to_jsonb(changed)),'[]') from changed;"));
 if(req.method==="PATCH"&&!req.headers.get("prefer")?.includes("return=representation"))return new Response(null,{status:204});
 if(req.headers.get("accept")?.includes("vnd.pgrst.object")){
  if(rows.length!==1)return json({code:"PGRST116",details:"The result contains "+rows.length+" rows",message:"Expected one row"},406);
  return json(rows[0]);
 }
 return json(rows);
}
export function fixtureTransport(sql,{canonical=false,environment="sandbox"}={}){
 let customer=null,subscription=null,deleteCount=0,refundCount=0,loseDelete=canonical;
 const payments=new Map(), posts={customer:0,subscription:0,topup:0};
 const page=data=>json({data,hasMore:false});
 const provider=async(req,u)=>{
  assert.equal(req.headers.get("access_token"),"fixture-asaas-key");
  const path=u.pathname.replace(/^\/v3/,""),method=req.method;
  if(method==="GET"){
   if(path==="/wallets/")return json({object:"list",totalCount:1,hasMore:false,data:[{object:"wallet",id:wallet}]});
   if(path==="/customers")return page(customer?[customer]:[]);
   if(path==="/customers/cus_http")return json(customer);
   if(path==="/subscriptions")return page(subscription?[subscription]:[]);
   if(path==="/subscriptions/sub_http")return json(subscription);
   if(path==="/subscriptions/sub_http/payments")return page(canonical?[...payments.values()].filter(x=>x.subscription==="sub_http"&&x.deleted!==true):[payments.get("pay_http_plan")]);
   if(path==="/payments")return page([...payments.values()].filter(x=>x.externalReference===u.searchParams.get("externalReference")));
   const m=path.match(/^\/payments\/(pay_http_(?:plan|topup|external|future|unknown))(\/pixQrCode|\/refunds)?$/);
   if(m&&payments.has(m[1]))return m[2]==="/refunds"?page(payments.get(m[1]).refunds??[]):m[2]?json({encodedImage:"iVBORw0KGgoAAAA=",payload:"000201fixture",expirationDate:new Date(Date.now()+3600000).toISOString()}):json(payments.get(m[1]));
  }
  if(canonical&&method==="DELETE"&&path==="/subscriptions/sub_http"){
   assert.equal(++deleteCount,1);subscription.deleted=true;
   for(const p of payments.values())if(p.subscription==="sub_http"&&["PENDING","OVERDUE"].includes(p.status))p.deleted=true;
   if(loseDelete){loseDelete=false;throw Error("synthetic DELETE response lost after commit");}
   return json({id:"sub_http",deleted:true});
  }
  if(canonical&&method==="POST"&&path==="/payments/pay_http_future/refund"){
   assert.equal(++refundCount,1);const b=await req.json();const p=payments.get("pay_http_future");
   assert.equal(b.value,p.value);p.status="REFUNDED";p.refunds=[{status:"DONE",value:p.value}];return json({status:"REFUNDED"});
  }
  if(method==="POST"){
   const b=await req.json();
   if(path==="/customers"){
    assert.equal(b.externalReference,shop);assert.equal(++posts.customer,1);
    customer={id:"cus_http",externalReference:shop};return json(customer);
   }
   if(path==="/subscriptions"){
    assert.equal(++posts.subscription,1);assert.equal(b.customer,"cus_http");assert.equal(b.value,14.9);
    subscription={...b,id:"sub_http",status:"ACTIVE"};
    payments.set("pay_http_plan",{id:"pay_http_plan",subscription:"sub_http",customer:"cus_http",billingType:"PIX",currency:"BRL",value:b.value,dueDate:b.nextDueDate,status:"PENDING"});
    throw Error("synthetic lost provider response after commit");
   }
   if(path==="/payments"){
    assert.equal(++posts.topup,1);assert.equal(b.customer,"cus_http");assert.equal(b.value,9.9);assert.match(b.externalReference,/^katalu-ai-/);
    const payment={...b,id:"pay_http_topup",currency:"BRL",status:"PENDING"};payments.set(payment.id,payment);return json(payment);
   }
  }
  throw Error("Unexpected simulated provider "+method+" "+path);
 };
 async function fetchFixture(input,init){
  const req=new Request(input,init),u=new URL(req.url);
  if(u.origin===(environment==="production"?"https://api.asaas.com":"https://api-sandbox.asaas.com"))return provider(req,u);
  assert.equal(u.origin,"https://roberto-fixture.invalid","external network forbidden");
  const token=req.headers.get("authorization")?.replace(/^Bearer /i,"");
  const claims=tokens.get(token);
  if(u.pathname==="/auth/v1/user"){
   if(!claims)return json({message:"Fixture token denied"},401);
   const user=JSON.parse(sql("select to_jsonb(u) from auth.users u where id="+literal(claims.sub)+";"));
   return json({...user,aud:"authenticated",role:"authenticated",app_metadata:{},user_metadata:{}});
  }
  assert(claims||token===serviceKey,"unrecognized fixture authorization");
  const prefix=rolePrefix(claims);
  try{
   const rpc=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_][a-z_0-9]*)$/);
   if(rpc){
    assert(rpcNames.has(rpc[1]),"unexpected RPC "+rpc[1]);
    const args=await req.json();
    const expr=Object.entries(args).map(([k,v])=>ident(k)+"=>"+literal(v)).join(",");
    return json(JSON.parse(sql(prefix+"select coalesce(to_jsonb(public."+ident(rpc[1])+"("+expr+"))::text,'null');")));
   }
   const table=u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
   assert(table);
   return restRows(sql,req,u,table[1],prefix,req.method==="PATCH"?await req.json():null);
  }catch(e){
   console.error("fixture REST",u.pathname,String(e.stderr??e.message));
   return json({code:"FIXTURE_SQL_ERROR",message:String(e.stderr??"").match(/ERROR:\s+(BILLING_[A-Z_]+)/)?.[1]??"Fixture operation failed"},400);
  }
 }
 return {fetchFixture,payments,posts,subscription:()=>subscription,deleteCount:()=>deleteCount,refundCount:()=>refundCount};
}
