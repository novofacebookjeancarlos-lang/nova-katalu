import test from "node:test";
import assert from "node:assert/strict";
import {addonChangeSchedule,validAddonQuantity,buildAddonBasket,addonQuantityLimit} from "../src/features/commercial-ui/contracts.ts";
const items=[{code:"plan.catalog.base",quantity:1},{code:"expansion.photos.plus5",quantity:2},{code:"addon.bling",quantity:1}];
test("removal and reduction always schedule at renewal",()=>{
 assert.equal(addonChangeSchedule(items,{"addon.bling":0},false),true);
 assert.equal(addonChangeSchedule(items,{"expansion.photos.plus5":1},false),true);
});
test("mixed basket preserves required renewal even when last selection increases",()=>{
 assert.equal(addonChangeSchedule(items,{"addon.bling":0,"expansion.photos.plus5":3},false),true);
 assert.equal(addonChangeSchedule(items,{"expansion.photos.plus5":3},false),false);
 assert.equal(addonChangeSchedule(items,{"expansion.photos.plus5":3},true),true);
});
test("empty, fractional and out-of-range quantities never request a quote",()=>{
 for(const n of [NaN,Infinity,-1,1.5,21])assert.equal(validAddonQuantity(n,20),false);
 for(const n of [0,1,20])assert.equal(validAddonQuantity(n,20),true);
});

const base={code:"plan.catalog.base",offerId:"new-base",version:"v2",monthlyUnitCents:1990,state:"available",maxQuantity:1};
const oldAddon={code:"addon.bling",offerId:"new-bling",version:"v2",monthlyUnitCents:999,state:"paused",maxQuantity:1};
const fresh={code:"expansion.photos.plus5",offerId:"photos",version:"v1",monthlyUnitCents:300,state:"available",maxQuantity:20};
const frozen=[{code:base.code,offerId:"old-base",priceVersion:"v1",monthlyUnitCents:1490,quantity:1},{code:oldAddon.code,offerId:"old-bling",priceVersion:"v1",monthlyUnitCents:499,quantity:1}];
test("retained lines preserve historical IDs even when published version changes",()=>{
 assert.deepEqual(buildAddonBasket(frozen,[base,oldAddon,fresh],{[fresh.code]:{offer:fresh,quantity:2}}),[{offerId:"old-base",quantity:1},{offerId:"old-bling",quantity:1},{offerId:"photos",quantity:2}]);
});
test("paused historical line can be removed; new paused purchases remain denied",()=>{
 assert.deepEqual(buildAddonBasket(frozen,[base,oldAddon],{[oldAddon.code]:{offer:oldAddon,quantity:0}}),[{offerId:"old-base",quantity:1}]);
 assert.equal(addonQuantityLimit(oldAddon,frozen),1);
 assert.equal(addonQuantityLimit(oldAddon,frozen.slice(0,1)),0);
 assert.throws(()=>buildAddonBasket(frozen.slice(0,1),[base,oldAddon],{[oldAddon.code]:{offer:oldAddon,quantity:1}}),/COMMERCIAL_EXISTING_PRICE_UNAVAILABLE/);
});
test("no automatic repricing or historical quantity increase",()=>{
 assert.throws(()=>buildAddonBasket(frozen,[base,oldAddon],{[oldAddon.code]:{offer:oldAddon,quantity:2}}),/COMMERCIAL_EXISTING_PRICE_UNAVAILABLE/);
 assert.throws(()=>buildAddonBasket([{...frozen[0],offerId:undefined}],[base,fresh],{[fresh.code]:{offer:fresh,quantity:1}}),/COMMERCIAL_EXISTING_PRICE_UNAVAILABLE/);
});
