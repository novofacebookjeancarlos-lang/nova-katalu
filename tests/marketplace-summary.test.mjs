import test from "node:test";
import assert from "node:assert/strict";
import {readMarketplaceSummary} from "../src/features/marketplace/merchant-summary.server.ts";
import {parseMarketplaceSummary,marketplaceChannels} from "../src/features/marketplace/merchant-summary.ts";
const shop="00000000-0000-4000-8000-000000000001";
function database(fail=false){
 const calls=[];
 const db={from(table){
   const filters=[];const query={select(fields,options){assert.equal(options.count,"exact");assert.equal(options.head,true);assert(!fields.includes("token"));return query;},
     eq(key,value){filters.push([key,value]);return query;},in(key,value){filters.push([key,value]);return query;},
     then(resolve,reject){calls.push({table,filters});const channel=filters.find(x=>x[0]==="channel"||x[0]==="provider")?.[1];
       return Promise.resolve(fail&&channel==="shopee"?{error:{message:"private"},count:null}:{error:null,count:table==="commerce_connections"?0:2}).then(resolve,reject);}};
   return query;
 }};
 return {db,calls};
}
test("summary reads only requested tenant/channel/production and returns no tokens",async()=>{
 const {db,calls}=database();
 const result=await readMarketplaceSummary(db,shop);
 assert.equal(calls.length,15);
 for(const {filters} of calls){assert(filters.some(x=>x[0]==="store_id"&&x[1]===shop));assert(filters.some(x=>x[0]==="environment"&&x[1]==="production"));assert(filters.some(x=>["channel","provider"].includes(x[0])&&marketplaceChannels.includes(x[1])));}
 assert.equal(result.channels.length,3);assert(result.channels.every(x=>x.readiness==="not_homologated"&&x.localConnection==="none"&&x.listings===2));
 assert.deepEqual(parseMarketplaceSummary(result,shop),result);
});
test("partial database failures are unavailable rather than invented zero",async()=>{
 const result=await readMarketplaceSummary(database(true).db,shop);
 const shopee=result.channels.find(x=>x.channel==="shopee");
 assert.equal(shopee.listings,null);assert.equal(shopee.pendingJobs,null);assert.equal(shopee.localConnection,"unknown");
 assert.equal(result.channels.find(x=>x.channel==="mercado_livre").listings,2);
 assert(!JSON.stringify(result).includes("private"));
});
test("client rejects foreign stores, duplicate channels and unapproved readiness",async()=>{
 const result=await readMarketplaceSummary(database().db,shop);
 assert.equal(parseMarketplaceSummary(result,"another"),null);
 assert.equal(parseMarketplaceSummary({...result,environment:"sandbox"},shop),null);
 assert.equal(parseMarketplaceSummary({...result,channels:[result.channels[0],result.channels[0],result.channels[2]]},shop),null);
 assert.equal(parseMarketplaceSummary({...result,channels:[{...result.channels[0],readiness:"ready"},...result.channels.slice(1)]},shop),null);
});
