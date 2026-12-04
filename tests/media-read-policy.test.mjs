import {test} from "node:test";
import assert from "node:assert/strict";
import {parseMediaReference,catalogReferencesMedia,canReadMedia} from "../src/features/security-foundation/media-read-policy.ts";
const shop="94000000-0000-4000-8000-000000000001",other="94000000-0000-4000-8000-000000000002";
const key=`vitrina-media/${shop}/product/94000000-0000-4000-8000-000000000010.webp`;
const ref=parseMediaReference(key);
const url="https://example.invalid/api/media?key="+encodeURIComponent(key);
const lookup=async()=>({slug:"test",suspended_at:null});
const catalog={id:shop,theme:{},products:[{photos:[url]}]};
const anon=(data,error=null)=>({rpc:async()=>({data,error})});
test("only exact published references of the same tenant permit anonymous reads",async()=>{
 assert.ok(ref);assert.equal(parseMediaReference(key+"/../evil"),null);
 assert.equal(catalogReferencesMedia(catalog,ref),true);
 assert.equal(catalogReferencesMedia({...catalog,id:other},ref),false);
 assert.equal(catalogReferencesMedia({id:shop,products:[{photos:[url+"x"]}]},ref),false);
 assert.equal(await canReadMedia(ref,anon(catalog),null,lookup),true);
 assert.equal(await canReadMedia(ref,anon(null),null,lookup),false);
 assert.equal(await canReadMedia(ref,anon(catalog),null,async()=>({slug:"test",suspended_at:"now"})),false);
 assert.equal(await canReadMedia(ref,anon(catalog,new Error("denied")),null,lookup),false);
});
test("unpublished references require verified same-tenant ownership",async()=>{
 const owner=allowed=>async()=>allowed;
 assert.equal(await canReadMedia(ref,anon(null),owner(true),lookup),true);
 assert.equal(await canReadMedia(ref,anon(null),owner(false),lookup),false);
 // A still-valid bearer whose session no longer exists must not authorize private media.
 assert.equal(await canReadMedia(ref,anon(null),async()=>false,async()=>null),false);
 // Published objects remain available anonymously even after logout.
 assert.equal(await canReadMedia(ref,anon(catalog),owner(false),lookup),true);
});

test("exact published reference fast path avoids loading entire catalog; explicit denial never falls back",async()=>{
 let calls=0;const db={rpc:async()=>{calls++;return {data:catalog,error:null};}};
 assert.equal(await canReadMedia(ref,db,null,lookup,async()=>true),true);
 assert.equal(await canReadMedia(ref,db,null,lookup,async()=>false),false);
 assert.equal(calls,0);
 assert.equal(await canReadMedia(ref,db,null,lookup,async()=>null),true);
 assert.equal(calls,1);
});

test("legacy R2 references preserve publication ownership",()=>{
 assert.equal(catalogReferencesMedia({id:shop,products:[{photos:["https://img.kataluu.com.br/"+key]}]},ref),true);
 assert.equal(catalogReferencesMedia({id:other,products:[{photos:["https://img.kataluu.com.br/"+key]}]},ref),false);
});
