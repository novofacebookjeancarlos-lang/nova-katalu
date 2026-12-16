const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const photo="/store-demos/moda-1-1.webp";
const copy=x=>JSON.parse(JSON.stringify(x)); // JSONB and PostgREST never retain undefined properties.
function auth(req){assert.equal(req.headers().authorization,"Bearer test-token");}
function scope(req,shop,actual){auth(req);assert.equal(actual,shop);}
function state(data){
 return data.remaining??={suppliers:[],purchases:[],imports:new Set(),staged:new Map(),promoted:new Map(),cancelled:[],revision:0,connections:[],domain:null,accountEmail:null};
}
function expenseTotals(data){
 data.catalog_finance_summary.open_cents=data.catalog_expenses.filter(e=>!e.paid_date).reduce((s,e)=>s+e.amount_cents,0);
 data.catalog_finance_summary.paid_expenses_cents=data.catalog_expenses.filter(e=>e.paid_date).reduce((s,e)=>s+e.amount_cents,0);
}
function syncCounts(data){data.merchant_plan_limits.productCount=data.products.length;data.commercial.productsUsed=data.products.length;}
async function remainingRequest(route,data,calls,shop,owner){
 const req=route.request(),url=new URL(req.url()),key=url.pathname.split("/").at(-1),method=req.method(),q=url.searchParams;
 const s=state(data);
 const json=(value,status=200)=>route.fulfill({status,json:value});
 const write=()=>{const p=req.postDataJSON();calls.push({key,method,p});return p;};
 if(key==="products"&&method==="HEAD"){
  scope(req,shop,q.get("store_id")?.slice(3));await route.fulfill({status:200,headers:{"content-range":"*/"+data.products.length,"access-control-expose-headers":"content-range"}});return true;
 }
 if(key==="catalog_imports"&&method==="GET"){scope(req,shop,q.get("store_id")?.slice(3));await json([...s.imports].map(digest=>({digest})));return true;}
 if(key==="commercial_import_catalog_atomic"&&method==="POST"){
  const p=write();scope(req,shop,p.shop);assert.match(p.backup_digest,/^[0-9a-f]{64}$/);assert.ok(p.products.length>=1&&p.products.length<=100);
  if(s.imports.has(p.backup_digest)){await json(false);return true;}
  for(const category of p.category_names){if(!data.categories.some(c=>c.name===category))data.categories.push({id:randomUUID(),name:category,photo:p.category_photos.find(c=>c.name===category)?.photo??null});}
  for(const item of p.products){assert.ok(item.photos.every(url=>s.promoted.has(url)));const id=randomUUID();data.products.push({...item,id,store_id:shop,category_id:data.categories.find(c=>c.name===item.category)?.id??null,variants:item.variants.map(v=>({...v,id:randomUUID()}))});}
  s.imports.add(p.backup_digest);syncCounts(data);
  if(s.failImportAfterCommit){s.failImportAfterCommit=false;await json({code:"P0001",message:"Fixture: resposta perdida"},500);return true;}
  await json(true);return true;
 }
 if(["merchant_suppliers","merchant_purchases"].includes(key)&&method==="GET"){scope(req,shop,q.get("store_id")?.slice(3));await json(key==="merchant_suppliers"?s.suppliers:s.purchases);return true;}
 if(key==="merchant_suppliers"&&["POST","PATCH"].includes(method)){
  const p=write();scope(req,shop,p.store_id);assert.ok(p.name);
  if(method==="POST")s.suppliers.push({...p,id:randomUUID()});else{assert.equal(q.get("store_id"),"eq."+shop);const row=s.suppliers.find(x=>x.id===q.get("id")?.slice(3));assert.ok(row);Object.assign(row,p);}
  await route.fulfill({status:204});return true;
 }
 if(key==="save_merchant_purchase"&&method==="POST"){
  const p=write();scope(req,shop,p.shop);const supplier=s.suppliers.find(x=>x.id===p.supplier&&x.active);assert.ok(supplier);
  assert.ok(p.entries.length&&p.entries.every(l=>Number.isSafeInteger(l.quantity)&&l.quantity>0&&Number.isSafeInteger(l.unit_cost_cents)&&l.unit_cost_cents>=0));
  const row={id:p.purchase,store_id:shop,supplier_id:p.supplier,supplier_name:supplier.name,reference:p.invoice,ordered_on:p.ordered,due_on:p.due,lines:p.entries.map(l=>{const product=data.products.find(x=>x.variants.some(v=>v.id===l.variant_id));assert.ok(product);return {...l,name:product.name,label:product.variants.find(v=>v.id===l.variant_id).label};}),total_cents:p.entries.reduce((a,l)=>a+l.quantity*l.unit_cost_cents,0),status:"draft"};
  const old=s.purchases.find(x=>x.id===row.id);if(old){assert.equal(old.status,"draft");Object.assign(old,row);}else s.purchases.push(row);await json(null);return true;
 }
 if(key==="finish_merchant_purchase"&&method==="POST"){
  const p=write();scope(req,shop,p.shop);const row=s.purchases.find(x=>x.id===p.purchase);assert.ok(row);assert.ok(["receive","cancel"].includes(p.action));
  if(row.status==="draft"){row.status=p.action==="receive"?"received":"cancelled";if(p.action==="receive"){for(const l of row.lines)data.products.flatMap(x=>x.variants).find(v=>v.id===l.variant_id).stock+=l.quantity;data.catalog_expenses.push({id:randomUUID(),description:"Compra "+row.reference,amount_cents:row.total_cents,due_date:row.due_on,paid_date:null});expenseTotals(data);}}
  await json(null);return true;
 }
 if(key==="catalog_expenses"){
  if(method==="GET"){scope(req,shop,q.get("store_id")?.slice(3));let rows=data.catalog_expenses;if(q.get("paid_date")==="is.null")rows=rows.filter(x=>!x.paid_date);if(q.get("paid_date")==="not.is.null")rows=rows.filter(x=>x.paid_date);await json(rows);return true;}
  if(["POST","PATCH"].includes(method)){const p=write();scope(req,shop,method==="POST"?p.store_id:q.get("store_id")?.slice(3));if(s.failExpense){s.failExpense=false;await json({message:"Fixture: despesa recusada",code:"P0001"},400);return true;}let row;if(method==="POST"){row={...p,id:randomUUID()};data.catalog_expenses.push(row);}else{row=data.catalog_expenses.find(x=>x.id===q.get("id")?.slice(3));assert.ok(row);Object.assign(row,p);}expenseTotals(data);await json({id:row.id});return true;}
 }
 if(key==="save_store_theme_patch"&&method==="POST"){
  const p=write();scope(req,shop,p.p_store);assert.deepEqual(p.p_expected,copy(data.store.draft),"expected draft must match serialized JSONB");if(s.failTheme){s.failTheme=false;await json({message:"STORE_CONCURRENT_EDIT",code:"P0001"},400);return true;}
  const patch=p.p_patch;data.store.draft=copy({...data.store.draft,...patch,settings:{...data.store.draft.settings,...patch.settings}});s.revision++;await json({draft:data.store.draft,revision:s.revision});return true;
 }
 if(key==="publish_store_if_revision"&&method==="POST"){const p=write();scope(req,shop,p.p_store);assert.equal(p.p_expected_revision,s.revision);data.store.published=copy(data.store.draft);await json(true);return true;}
 if(key==="stores"&&method==="GET"&&q.get("select")==="published"){scope(req,shop,q.get("id")?.slice(3));await json({published:data.store.published});return true;}
 if(key==="save_checkout_delivery_mode"&&method==="POST"){const p=write();scope(req,shop,p.shop);assert.equal(p.expected_mode,data.store.checkout_delivery_mode);assert.ok(["payment_only","payment_and_shipping","whatsapp"].includes(p.mode));data.store.checkout_delivery_mode=p.mode;await json(p.mode);return true;}
 if(key==="save_store_shipping_settings_cas"&&method==="POST"){const p=write();scope(req,shop,p.shop);const prev=data.store.draft.settings??{};assert.equal(p.p_expected_origin,prev.originPostalCode??"");assert.equal(p.p_expected_pickup,prev.allowPickup===true);const next={originPostalCode:p.origin_postal_code,allowPickup:p.allow_pickup};data.store.draft.settings={...prev,...next};if(data.store.published)data.store.published.settings={...data.store.published.settings,...next};await json({...next,active:true});return true;}
 if(key==="commerce_connection_status"&&method==="POST"){const p=req.postDataJSON();scope(req,shop,p.shop);await json(s.connections);return true;}
 if(url.pathname.endsWith("/auth/v1/user")&&method==="PUT"){auth(req);const p=write();assert.ok(p.email&&p.email!==owner.email);s.accountEmail=p.email;await json({...owner,new_email:p.email});return true;}
 return false;
}
async function remainingApi(route,data,calls,shop,origin){
 const req=route.request(),url=new URL(req.url()),s=state(data);
 if(url.origin!==origin)return false;
 const json=(value,status=200)=>route.fulfill({status,json:value});
 if(url.pathname==="/api/media"){
  if(url.searchParams.get("import_stage")==="1"){scope(req,shop,req.headers()["x-shop"]);assert.equal(req.headers()["content-type"],"image/png");const op=req.headers()["x-import-operation"];assert.match(op,/^[0-9a-f-]{36}$/);const key="fixture/"+op+"/"+randomUUID();s.staged.set(key,op);calls.push({key:"import_stage",op});await json({key});return true;}
  if(url.searchParams.get("import_promote")==="1"){const p=req.postDataJSON();scope(req,shop,p.shop);assert.ok(s.staged.has(p.key));const media=photo+"?import="+randomUUID();s.promoted.set(media,p.key);calls.push({key:"import_promote",p});await json({url:media});return true;}
  if(url.searchParams.get("import_cancel")==="1"){const p=req.postDataJSON();scope(req,shop,p.shop);s.cancelled.push(p.operation);for(const [k,op] of s.staged)if(op===p.operation)s.staged.delete(k);calls.push({key:"import_cancel",p});await json({ok:true});return true;}
 }
 if(url.pathname==="/api/integrations/start"||url.pathname==="/api/integrations/disconnect"){
  const p=req.postDataJSON();scope(req,shop,p.storeId);assert.ok(["mercadopago","melhorenvio"].includes(p.provider));calls.push({key:url.pathname,p});
  if(url.pathname.endsWith("disconnect")){s.connections=s.connections.filter(c=>c.provider!==p.provider);await json({disconnected:true});}
  else if(p.action==="check"){assert.ok(s.connections.some(c=>c.provider===p.provider));await json({connected:true,environment:"sandbox",checkedAt:"2026-12-16T12:00:00Z"});}
  else await json({authorizeUrl:"https://auth.mercadopago.com/fixture-oauth"});
  return true;
 }
 if(url.pathname==="/api/billing/account"&&url.searchParams.get("domain")==="1"){
  auth(req);if(req.method()==="POST"){const p=req.postDataJSON();calls.push({key:"domain",p});if(p.action==="reserve"){assert.equal(p.hostname,"www.lojista-qa.com.br");s.domain={hostname:p.hostname,hostnameStatus:"pending",sslStatus:"pending",dnsReady:false,detached:false,checking:false};}else if(p.action==="verify"){assert.ok(s.domain);Object.assign(s.domain,{hostnameStatus:"active",sslStatus:"active",dnsReady:true,detached:false});}else if(p.action==="detach"){assert.equal(p.confirm,true);assert.ok(s.domain);s.domain.detached=true;}else throw Error("Unknown domain action");}
  await json({available:true,allowed:true,target:"fixture.kataluu.com.br",storeUrl:origin+"/loja/"+data.store.slug,published:true,domain:s.domain});return true;
 }
 return false;
}
module.exports={remainingRequest,remainingApi,state};
