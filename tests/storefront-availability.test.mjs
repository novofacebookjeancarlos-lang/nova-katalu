import {test} from "node:test";
import assert from "node:assert/strict";
import {checkoutAvailability} from "../src/features/storefront-checkout/availability.server.ts";
const env={ENABLE_COMMERCE_OAUTH:"true",STOREFRONT_CHECKOUT_ENABLED:"true",MP_MODE:"production",MP_PRODUCTION_ENABLED:"true",ME_MODE:"production",ME_PRODUCTION_ENABLED:"true",ME_FULFILLMENT_ENABLED:"true"};
const shopId="12345678-1234-4123-8123-123456789001";
const limits={maxProducts:100,maxPhotosPerProduct:10,maxCategories:20,maxVariantsPerProduct:100,maxAiImages:5};
const store={id:shopId,published:{settings:{allowPickup:true}},sales_mode:"storefront",suspended_at:null};
const connections=[{provider:"mercadopago",environment:"production",provider_user_id:"100"},{provider:"melhorenvio",environment:"production",provider_user_id:"200"}];
function db({allowed=true,runtime={enabled:true,environment:"production"},providers=connections,error=null}={}){
 return {rpc:async(name,args)=>{assert.equal(name,"commercial_operational_access");assert.deepEqual(args,{shop:shopId,operation:"storefront.checkout"});return {data:{version:1,storeId:shopId,operation:"storefront.checkout",allowed,revision:"r1",code:allowed?null:"COMMERCIAL_DENIED",limits:allowed?limits:null},error};},from(name){assert.ok(["storefront_checkout_runtime","commerce_connections"].includes(name));return {select(){return this;},eq(){return this;},single:async()=>({data:runtime,error:null}),then(resolve){return Promise.resolve({data:providers,error:null}).then(resolve);}};}};
}
test("checkout uses canonical public entitlement, not legacy active subscription",async()=>{
 assert.deepEqual(await checkoutAvailability(db(),store,env),{enabled:true,deliveryReady:true,pickup:true,shipping:false});
 assert.equal((await checkoutAvailability(db({allowed:false}),store,env)).enabled,false);
 assert.equal((await checkoutAvailability(db({error:{message:"failed"}}),store,env)).enabled,false);
 assert.equal((await checkoutAvailability(db({runtime:{enabled:true,environment:"sandbox"}}),store,env)).enabled,false);
 assert.equal((await checkoutAvailability(db({providers:connections.slice(1)}),store,env)).enabled,false);
 assert.equal((await checkoutAvailability(db(),{...store,suspended_at:"now"},env)).enabled,false);
 assert.equal((await checkoutAvailability(db(),{...store,published:null},env)).enabled,false);
 assert.equal((await checkoutAvailability(db(),store,{...env,STOREFRONT_CHECKOUT_ENABLED:"false"})).enabled,false);
});
test("missing delivery keeps bag available but cannot start payment; shipping requires verified provider and CEP",async()=>{
 const noDelivery={...store,published:{settings:{}}};
 assert.deepEqual(await checkoutAvailability(db(),noDelivery,env),{enabled:true,deliveryReady:false,pickup:false,shipping:false});
 const shipping={...store,published:{settings:{originPostalCode:"74000000"}}};
 assert.equal((await checkoutAvailability(db(),shipping,env)).shipping,true);
 assert.equal((await checkoutAvailability(db({providers:connections.slice(0,1)}),shipping,env)).deliveryReady,false);
});

import {storefrontIds,getThemeId} from "../src/features/storefront/config/defaults.ts";
test("Vitrine V2, Moda and Catálogo clássico remain available alongside Premium",()=>{assert.deepEqual(storefrontIds,["colecoes","classico","vitrine2","premium-masculino","premium-showroom","premium-cosmeticos","premium-perfumaria"]);for(const retired of ["geral","fitness","sneakers","rituais"])assert.equal(getThemeId(retired),"classico");assert.equal(getThemeId("colecoes"),"colecoes");});

test("owner-only readiness explains checkout and shipping blockers without changing public status",async()=>{
 const {checkoutDiagnostic}=await import("../src/features/storefront-checkout/availability.server.ts");
 const checked=await checkoutDiagnostic(db(),store,env);
 assert.equal(checked.enabled,true);
 assert.equal(checked.deliveryReady,true);
 assert.equal(checked.shipping,false);
 assert.ok(checked.notices.some(x=>x.includes("CEP")));
 const missing=await checkoutDiagnostic(db(),{...store,published:{settings:{}}},env);
 assert.equal(missing.enabled,true);
 assert.equal(missing.deliveryReady,false);
 assert.ok(missing.blockers.some(x=>x.includes("retirada")));
 const disabled=await checkoutDiagnostic(db(),store,{...env,STOREFRONT_CHECKOUT_ENABLED:"false"});
 assert.equal(disabled.enabled,false);
 assert.ok(disabled.blockers.some(x=>x.includes("conciliação")));
 const mismatch=await checkoutDiagnostic(db({runtime:{enabled:true,environment:"sandbox"}}),store,env);
 assert.equal(mismatch.enabled,false);
 assert.ok(mismatch.blockers.some(x=>x.includes("ambiente")));
});

test("só pagamento permite entrega a combinar e retirada com Mercado Pago", async () => {
 const manual={...store,checkout_delivery_mode:"payment_only",published:{settings:{originPostalCode:"74000000"}}};
 assert.deepEqual(await checkoutAvailability(db({providers:connections.slice(0,1)}),manual,env),
   {enabled:true,deliveryReady:true,pickup:true,shipping:false,manualDelivery:true});
 assert.equal((await checkoutAvailability(db(),manual,env)).shipping,false);
 assert.equal((await checkoutAvailability(db({providers:connections.slice(1)}),manual,env)).enabled,false);
});

test("pagamento e frete exige as duas integrações, mesmo com retirada habilitada", async () => {
 const freight={...store,checkout_delivery_mode:"payment_and_shipping",published:{settings:{allowPickup:true,originPostalCode:"74000000"}}};
 assert.equal((await checkoutAvailability(db({providers:connections.slice(0,1)}),freight,env)).deliveryReady,false);
 assert.equal((await checkoutAvailability(db(),freight,env)).shipping,true);
 assert.equal((await checkoutAvailability(db(),freight,env)).deliveryReady,true);
});
