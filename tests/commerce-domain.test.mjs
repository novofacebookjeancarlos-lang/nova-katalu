import {test} from "node:test";
import assert from "node:assert/strict";
import {aggregateVariantQuantities,availableQuantity,canRestockAfterRefund,
  channelOrderKey,databaseChannelCode,requiresOperationalReview} from "../src/features/storefront-checkout/commerce-domain.ts";

test("duplicate historic variants are summed before transactional stock validation",()=>{
 assert.deepEqual(aggregateVariantQuantities([
  {variantId:"b",quantity:2},{variantId:"a",quantity:1},
  {variantId:"b",quantity:5},
 ]),[{variantId:"a",quantity:1},{variantId:"b",quantity:7}]);
 assert.throws(()=>aggregateVariantQuantities([{variantId:"a",quantity:2147483647},
  {variantId:"a",quantity:1}]));
 assert.throws(()=>aggregateVariantQuantities([{variantId:"a",quantity:0}]));
});
test("available stock subtracts active reservations and safety stock, not already debited sales",()=>{
 assert.equal(availableQuantity({variantId:"v",onHand:10,reserved:3,safetyStock:2,committed:5,inTransit:1}),5);
 assert.equal(availableQuantity({variantId:"v",onHand:2,reserved:10,safetyStock:0,committed:0,inTransit:0}),0);
});
test("refund is NOT physical receipt of products shipped/delivered",()=>{
 for(const status of ["shipped","delivered","returned"]){
   assert.equal(canRestockAfterRefund(status,false,"resellable"),false);
   assert.equal(canRestockAfterRefund(status,true,"damaged"),false);
   assert.equal(canRestockAfterRefund(status,true,"resellable"),true);
 }
 assert.equal(canRestockAfterRefund("ready",false,"resellable"),true);
 assert.equal(canRestockAfterRefund("blocked",false,"resellable"),false);
 assert.equal(requiresOperationalReview(true,false,"blocked"),true);
});
test("three simulated sales channels use the same stock authority and idempotency keys",()=>{
 const storeId="tenant-1",stock=new Map([["sku-41",2]]);
 const seen=new Set(),reservations=new Map();
 const reserve=(channel,externalAccountId,externalOrderId,qty)=>{
  const identity={storeId,channel,externalAccountId,externalOrderId,originEventId:"evt"};
  const key=channelOrderKey(identity);
  if(seen.has(key))return "already_reserved";
  const available=stock.get("sku-41")??0;
  if(available<qty)return "insufficient";
  stock.set("sku-41",available-qty);seen.add(key);reservations.set(key,qty);
  return "reserved";
 };
 assert.equal(reserve("kataluu","store","a1",1),"reserved");
 assert.equal(reserve("tiktok_shop","user-t","t1",1),"reserved");
 assert.equal(reserve("mercado_livre","user-m","m1",1),"insufficient");
 assert.equal(reserve("tiktok_shop","user-t","t1",1),"already_reserved");
 assert.equal(stock.get("sku-41"),0);
 // Only one authoritative ledger was used; this is a pure simulation, not a DB concurrency test.
});

test("future channels require no domain-code redeploy and Katáluu maps to online",()=>{
 assert.equal(databaseChannelCode("kataluu"),"online");
 assert.equal(databaseChannelCode("online"),"online");
 assert.equal(databaseChannelCode("amazon"),"amazon");
 assert.equal(databaseChannelCode("meta"),"meta");
 assert.throws(()=>databaseChannelCode("shop/other"));
 const identity={storeId:"shop",channel:"kataluu",externalAccountId:"a",externalOrderId:"b",originEventId:"evt"};
 assert.equal(channelOrderKey(identity),channelOrderKey({...identity,channel:"online"}));
});
