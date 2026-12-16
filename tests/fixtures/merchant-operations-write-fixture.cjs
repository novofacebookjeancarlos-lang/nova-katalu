const assert=require("node:assert/strict");
function check(request,shop,expected){assert.equal(shop,expected);assert.equal(request.headers().authorization,"Bearer test-token");}
const findVariant=(data,id)=>data.products.flatMap(x=>x.variants).find(x=>x.id===id);
async function operationRequest(route,data,calls,shop){
 const request=route.request(),url=new URL(request.url()),key=url.pathname.split("/").at(-1);
 if(request.method()!=="POST"||!["adjust_catalog_stock_with_operation","confirm_whatsapp_order","cancel_whatsapp_order"].includes(key))return false;
 const p=request.postDataJSON();check(request,p.shop,shop);calls.push({key,p});
 if(key==="adjust_catalog_stock_with_operation"){
  assert.match(p.operation_id,/^[0-9a-f-]{36}$/i);assert.ok(Number.isSafeInteger(p.quantity)&&p.quantity!==0&&p.reason.trim());
  const variant=findVariant(data,p.variation);assert.ok(variant,"known variation");
  const operations=data.stockOperations??=new Map();
  const existing=operations.get(p.operation_id);
  if(existing){assert.deepEqual(existing.p,p,"idempotent retry uses identical payload");await route.fulfill({json:existing.balance});return true;}
  if(variant.stock+p.quantity<0){await route.fulfill({status:400,json:{code:"P0001",message:"Saldo insuficiente"}});return true;}
  variant.stock+=p.quantity;operations.set(p.operation_id,{p,balance:variant.stock});
  data.stock_adjustments.unshift({id:p.operation_id,variant_id:p.variation,delta:p.quantity,balance:variant.stock,reason:p.reason,created_at:new Date().toISOString()});
  // A lost response after the simulated transaction is more demanding than a rejection before write.
  if(data.stockFailAfterCommit===p.variation){data.stockFailAfterCommit=null;await route.fulfill({status:500,json:{code:"P0001",message:"Fixture: resposta perdida"}});return true;}
  await route.fulfill({json:variant.stock});return true;
 }
 const order=data.orders.find(o=>o.id===p.order_id&&o.store_id===shop&&o.channel==="whatsapp");assert.ok(order);
 const control=data.orderWriteControl;
 if(control?.hold)await control.hold;
 if(control?.failNext){control.failNext=false;await route.fulfill({status:400,json:{code:"P0001",message:"Fixture: pedido não atualizado"}});return true;}
 if(key==="confirm_whatsapp_order"&&!order.confirmed_at&&order.status==="requested"){
  for(const item of order.items){const v=findVariant(data,item.variant);assert.ok(v&&v.stock>=item.quantity);v.stock-=item.quantity;}
  order.confirmed_at="2026-12-16T10:00:00Z";data.catalog_finance_summary.revenue_cents+=order.total_cents;
 }
 if(key==="cancel_whatsapp_order"&&order.status==="requested"){
  if(order.confirmed_at){for(const item of order.items)findVariant(data,item.variant).stock+=item.quantity;data.catalog_finance_summary.revenue_cents-=order.total_cents;}
  order.status="canceled";
 }
 await route.fulfill({json:null});return true;
}
module.exports={operationRequest};
