import {test} from "node:test";
import assert from "node:assert/strict";
import {checkoutAvailability} from "../src/features/storefront-checkout/availability.server.ts";
const env={ENABLE_COMMERCE_OAUTH:"true",STOREFRONT_CHECKOUT_ENABLED:"true",MP_MODE:"production",MP_PRODUCTION_ENABLED:"true",ME_MODE:"production",ME_PRODUCTION_ENABLED:"true",ME_FULFILLMENT_ENABLED:"true"};
const store={id:"shop",published:{settings:{allowPickup:true}},sales_mode:"storefront",suspended_at:null};
const connections=[{provider:"mercadopago",environment:"production",provider_user_id:"100"},{provider:"melhorenvio",environment:"production",provider_user_id:"200"}];
function db({allowed=true,runtime={enabled:true,environment:"production"},providers=connections,error=null}={}){
 return {rpc:async(name,args)=>{assert.equal(name,"store_access_allowed");assert.equal(args.shop,"shop");return {data:allowed,error};},from(name){assert.ok(["storefront_checkout_runtime","commerce_connections"].includes(name));return {select(){return this;},eq(){return this;},single:async()=>({data:runtime,error:null}),then(resolve){return Promise.resolve({data:providers,error:null}).then(resolve);}};}};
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

import {selectableStorefrontIds,selectableThemeId,getThemeId} from "../src/features/storefront/config/defaults.ts";
test("only Moda and Catálogo clássico are selectable; old layouts remain renderable",()=>{assert.deepEqual(selectableStorefrontIds,["colecoes","classico"]);assert.equal(selectableThemeId("fitness"),"classico");assert.equal(selectableThemeId("colecoes"),"colecoes");assert.equal(getThemeId("fitness"),"fitness");});
