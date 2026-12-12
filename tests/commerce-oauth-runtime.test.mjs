import {test} from "node:test";
import assert from "node:assert/strict";
import {retainOAuthCallback} from "../src/features/commerce/oauth-callback-runtime.server.ts";

test("OAuth retains the original invocation and awaits the guarded write",async()=>{
 let resolve,registered,runs=0;
 const operation=new Promise(done=>{resolve=done;});
 const result=retainOAuthCallback(()=>{runs++;return operation;},task=>{registered=task;});
 assert.equal(runs,1);assert.ok(registered instanceof Promise);
 let finished=false;void result.then(()=>{finished=true;});
 await Promise.resolve();assert.equal(finished,false);
 resolve("saved");
 assert.equal(await result,"saved");await registered;assert.equal(runs,1);
});
test("OAuth lifetime registration never turns a failed callback into a success",async()=>{
 let registered;
 const result=retainOAuthCallback(async()=>{throw Error("save failed");},task=>{registered=task;});
 await assert.rejects(result,/save failed/);
 await registered;
});
