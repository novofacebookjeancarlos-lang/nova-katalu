import {test} from "node:test";
import assert from "node:assert/strict";
import {discardUnpublishedUpload} from "../src/features/commerce/media-cleanup.server.ts";
const shop="12345678-1234-4123-8123-123456789000";
const key="vitrina-media/"+shop+"/product/12345678-1234-4123-8123-123456789001.webp";
test("only new unacknowledged tenant-scoped media keys are eligible for cleanup",async()=>{
 const calls=[];
 const object=async(p,init)=>{calls.push([p,init.method]);return new Response(null,{status:204})};
 assert.equal(await discardUnpublishedUpload(object,key),true);
 assert.deepEqual(calls,[[key,"DELETE"]]);
 assert.equal(await discardUnpublishedUpload(object,"vitrina-media/other/product/evil.webp"),false);
 assert.equal(await discardUnpublishedUpload(object,key+"/../x"),false);
 assert.equal(await discardUnpublishedUpload(object,"vitrina-google-feed/x"),false);
 assert.equal(calls.length,1);
});
test("R2 cleanup is a best-effort failure and never deletes referenced keys",async()=>{
 const calls=[];
 assert.equal(await discardUnpublishedUpload(async(p,init)=>{calls.push(init.method);throw Error("offline")},key),false);
 assert.deepEqual(calls,["DELETE"]);
});
