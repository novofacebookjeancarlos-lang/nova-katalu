const assert=require("node:assert/strict");
const {merchantProductPageFixture}=require("../merchant-product-page-fixture.cjs");

// Mutable state is owned by Node, outside the browser, and survives document reloads.
// This is a transport fixture, not a substitute for the PG17 writer/RLS tests.
function scoped(request,shop,expectedShop){
 assert.equal(shop,expectedShop,"fixture tenant");
 assert.equal(request.headers().authorization,"Bearer test-token","fixture authenticated request");
}
function syncCounts(data){
 data.merchant_plan_limits.productCount=data.products.length;
 data.commercial.productsUsed=data.products.length;
}
async function productRequest(route,data,calls,shop,owner){
 const request=route.request(),url=new URL(request.url()),key=url.pathname.split("/").at(-1),method=request.method();
 if(key==="merchant_product_page"&&method==="POST"){
  const variants=data.products.flatMap(p=>p.variants.map(v=>({...v,product_id:p.id,store_id:p.store_id})));
  await merchantProductPageFixture(route,{...data,variants},true,owner.id);return true;
 }
 if(key==="commercial_operational_access"&&method==="POST"){
  const p=request.postDataJSON();scoped(request,p.shop,shop);
  const denied=data.productWriteControl?.deny&&p.operation==="catalog.product.write";
  await route.fulfill({json:{version:1,storeId:shop,operation:p.operation,revision:"fixture-v1",allowed:!denied,code:denied?"COMMERCIAL_DENIED":null,limits:denied?null:{maxProducts:100,maxPhotosPerProduct:5}}});return true;
 }
 if(key==="save_catalog_product_with_subcategory"&&method==="POST"){
  const p=request.postDataJSON();scoped(request,p.shop,shop);calls.push({key,p});
  assert.match(p.product,/^[0-9a-f-]{36}$/i);
  assert.ok(p.product_name&&Number.isSafeInteger(p.product_price)&&p.product_price>=0);
  assert.ok(Array.isArray(p.options)&&p.options.length>0);
  const control=data.productWriteControl;
  if(control?.hold)await control.hold;
  if(control?.failNext){control.failNext=false;await route.fulfill({status:500,json:{code:"P0001",message:"Fixture: save rejected"}});return true;}
  const old=data.products.find(x=>x.id===p.product);
  const variants=p.options.map(v=>({id:v.id,label:v.label,stock:old?.variants.find(x=>x.id===v.id)?.stock??v.stock,sku:v.sku??null,photo:v.photo??null,price_cents:v.price_cents??null,attributes:v.attributes??{}}));
  const saved={...old,id:p.product,store_id:shop,category_id:p.category,subcategory_id:p.subcategory,name:p.product_name,description:p.product_description,
   price_cents:p.product_price,sale_price_cents:p.promotional_price,cost_cents:p.product_cost,sku:p.product_sku,barcode:p.product_barcode,
   photos:p.photo_urls,visible:old?.visible??true,archived_at:old?.archived_at??null,featured_launch:p.featured_launch,variants};
  if(old)Object.assign(old,saved);else data.products.push(saved);
  syncCounts(data);await route.fulfill({json:p.product});return true;
 }
 if(key==="products"&&method==="GET"&&url.searchParams.get("id")?.startsWith("in.(")){
  assert.equal(url.searchParams.get("store_id"),"eq."+shop);scoped(request,shop,shop);
  const ids=url.searchParams.get("id").slice(4,-1).split(",").map(x=>x.replace(/^"|"$/g,""));
  const rows=data.products.filter(x=>x.store_id===shop&&ids.includes(x.id)&&!x.archived_at);
  await route.fulfill({json:rows.map(({id,name,price_cents})=>({id,name,price_cents}))});return true;
 }
 if(key==="merchant_archive_product"&&method==="POST"){
  const p=request.postDataJSON();scoped(request,p.shop,shop);calls.push({key,p});
  const product=data.products.find(x=>x.id===p.item&&x.store_id===shop);
  assert.ok(product,"archive fixture product exists");assert.equal(typeof p.archive,"boolean");
  product.visible=false;product.archived_at=p.archive?"2026-12-16T00:00:00Z":null;
  await route.fulfill({json:null});return true;
 }
 if(key==="merchant_bulk_edit_products"&&method==="POST"){
  const p=request.postDataJSON();scoped(request,p.shop,shop);calls.push({key,p});
  assert.equal(p.operation,"price_set");assert.ok(Number.isFinite(p.amount)&&p.amount>0);
  const rows=data.products.filter(x=>x.store_id===shop&&p.product_ids.includes(x.id)&&!x.archived_at);
  assert.equal(rows.length,p.product_ids.length);
  for(const row of rows){row.price_cents=Math.round(p.amount*100);row.sale_price_cents=null;}
  await route.fulfill({json:rows.length});return true;
 }
 if(key==="storefront_shipping_products"&&method==="GET"&&url.searchParams.get("product_id")) {
  assert.equal(url.searchParams.get("store_id"),"eq."+shop);
  await route.fulfill({json:null});return true;
 }
 return false;
}
async function productDeleteRequest(route,data,calls,shop,origin){
 const request=route.request(),url=new URL(request.url());
 if(url.origin!==origin||url.pathname!=="/api/media"||url.searchParams.get("delete_products")!=="1")return false;
 assert.equal(request.method(),"POST");scoped(request,request.headers()["x-shop"],shop);
 const p=request.postDataJSON();calls.push({key:"delete_products",p});
 assert.ok(Array.isArray(p.ids)&&p.ids.length>0&&new Set(p.ids).size===p.ids.length);
 const deleted=data.products.filter(x=>x.store_id===shop&&p.ids.includes(x.id)).map(x=>x.id);
 assert.equal(deleted.length,p.ids.length);
 data.products.splice(0,data.products.length,...data.products.filter(x=>!deleted.includes(x.id)));
 syncCounts(data);
 await route.fulfill({json:{deleted,blocked:[],missing:[],cleanupPending:false}});return true;
}
module.exports={productRequest,productDeleteRequest};
