const assert=require("node:assert/strict");

// Test-only commercial authority. All writes are intercepted; no external
// provider, real charge or entitlement is created by this fixture.
const subscriptionId="00000000-0000-4000-8000-000000000031";
const quoteId="00000000-0000-4000-8000-000000000032";
const catalogId="00000000-0000-4000-8000-000000000033";
const offers=[
 {code:"plan.catalog.base",name:"Catálogo",kind:"base",mode:"catalog",products:150,photosPerProduct:5,service:null,dependencies:[],maxQuantity:1,offerId:catalogId,version:"1",monthlyUnitCents:2990,state:"available",private:false},
 {code:"plan.storefront.base",name:"Loja virtual",kind:"base",mode:"storefront",products:150,photosPerProduct:5,service:null,dependencies:[],maxQuantity:1,offerId:null,version:null,monthlyUnitCents:null,state:"unpriced",private:false}
];
async function attachCommercialUiFixture(page,fixtures,pix){
 let operation=null,issued=false,confirmed=false,courtesy=false;
 const active=()=>fixtures.subscriptions.find(row=>row.store_id===fixtures.stores[0]?.id&&row.status==="active"&&row.paid_until>="2026-12-02");
 const state=()=>{
  const paid=active();
  if(courtesy)return {allowed:true,panelAllowed:true,publicAllowed:true,reason:"active",source:"courtesy",mode:"catalog",subscriptionId,
   monthlyTotalCents:500,productsUsed:46,limits:{products:100,photos_per_product:5},activeUntilExclusive:"2099-01-05",
   nextDueOn:null,services:[],activeItems:[{code:"plan.catalog.private_teste_pagamento",kind:"base",quantity:1,priceVersion:"old",monthlyUnitCents:2990}],projectedItems:[],pendingOperations:[]};
  return {allowed:!!paid,panelAllowed:!!paid,publicAllowed:!!paid,reason:paid?"paid":"not_contracted",source:paid?"paid":"none",
   mode:paid?(fixtures.stores[0]?.sales_mode??"catalog"):null,
   ...(paid?{subscriptionId,monthlyTotalCents:2990,nextDueOn:paid.paid_until,activeUntilExclusive:"2099-01-02",limits:{products:150,photos_per_product:5},productsUsed:46,services:[],activeItems:[{code:"plan.catalog.base",kind:"base",quantity:1,priceVersion:"1",monthlyUnitCents:2990}],projectedItems:[]}:{}),
   pendingOperations:operation&&!paid?[{operationId:operation,kind:"initial",state:"pending",scheduledFor:null,validUntil:null}]:[]};
 };
 const finance=()=>({subscriptionId,currentMonthlyCents:courtesy?0:2990,futureMonthlyCents:courtesy?null:2990,projectedMonthlyCents:courtesy?null:2990,
  nextDueOn:courtesy?null:active()?.paid_until??null,financialStatus:"active",syncReview:false,recurrencePending:false,cancellation:null,operations:[],
  invoices:confirmed&&active()?[{payment_id:pix.id,provider_status:"RECEIVED",result:"applied",amount_cents:pix.amountCents,refund_done_cents:0,due_on:pix.dueOn,lines:[{offerCode:offers[0].code,quantity:1,allocatedCents:pix.amountCents}]}]:[]});
 await page.route("**/api/commercial**",route=>{
  const request=route.request(),url=new URL(request.url());
  if(request.method()==="GET")return route.fulfill({json:url.searchParams.get("view")==="state"?{state:state()}:{offers:request.headers().authorization?[...offers,{...offers[0],code:"plan.catalog.private_teste_pagamento",name:"Plano antigo de teste",private:true,offerId:"00000000-0000-4000-8000-000000000099",monthlyUnitCents:500}]:offers}});
  assert.equal(request.method(),"POST");
  assert.equal(request.headers().authorization,"Bearer test-token");
  const body=request.postDataJSON();
  if(body.action==="quote"){
   assert.deepEqual(body.items,[{offerId:catalogId,quantity:1}]);
   assert.equal(body.activationPreference,"immediate");
   assert.ok(!active()&&!operation&&fixtures.stores.length===1);
   return route.fulfill({json:{quote:{quoteId,quoteHash:"a".repeat(64),monthlyTotalCents:2990,currency:"BRL",mode:"catalog",expiresOn:"2099-01-01",items:[{offerId:catalogId,code:offers[0].code,version:"1",quantity:1,unitCents:2990,lineCents:2990,kind:"base"}]},terms:{quoteId,operationKind:"initial",chargeCents:2990}}});
  }
  if(body.action==="accept"){
   assert.equal(body.quoteId,quoteId);assert.equal(body.expectedHash,"a".repeat(64));assert.equal(body.confirmed,true);
   assert.match(body.operationId,/^[0-9a-f-]{36}$/i);assert.ok(!operation&&!active());
   operation=body.operationId;
   return route.fulfill({status:202,json:{finance:"awaiting_verified_provider_observation",accepted:{operationId:operation,state:"pending"}}});
  }
  if(body.action==="payBundle"||body.action==="recoverBundle"){
   assert.ok(operation);assert.equal(body.operationId,operation);
   if(body.action==="payBundle"){
    assert.equal(body.billingName,"Pessoa de teste");assert.equal(body.cpfCnpj,"52998224725");assert.ok(!issued);issued=true;
   }
   if(confirmed&&issued&&body.action==="recoverBundle"){
    fixtures.subscriptions=[{store_id:fixtures.stores[0].id,status:"active",paid_until:"2099-01-01",monthly_cents:2990}];
    return route.fulfill({json:{operationId:operation,state:"confirmed",pix:null}});
   }
   return route.fulfill({json:{operationId:operation,state:"pending",pix:issued?pix:null}});
  }
  throw Error("Unexpected commercial fixture action: "+body.action);
 });
 // An obsolete payment endpoint must never be reached by the current checkout.
 await page.route("**/api/billing/start",()=>{throw Error("Retired checkout used");});
 return {finance,setCourtesy(value){courtesy=value;},confirmProvider(){assert.ok(issued&&operation);confirmed=true;},pending(){return operation!==null&&!active();}};
}
module.exports={attachCommercialUiFixture};
