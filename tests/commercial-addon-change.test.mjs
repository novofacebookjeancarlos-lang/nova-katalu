import test from "node:test";
import assert from "node:assert/strict";
import {addonChangeSchedule,validAddonQuantity} from "../src/features/commercial-ui/contracts.ts";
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
