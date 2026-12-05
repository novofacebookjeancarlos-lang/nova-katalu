import test from "node:test";
import assert from "node:assert/strict";
import {issueProportionalPix} from "../src/features/platform-subscription/canonical-bundle-provider.server.ts";
const intent={customer:"cus_fixture",reference:"katalu-commercial-11111111-1111-4111-8111-111111111111",amountCents:700,dueOn:"2026-12-05"};
const payment={id:"pay_fixture",customer:intent.customer,externalReference:intent.reference,value:7,billingType:"PIX",dueDate:intent.dueOn,status:"PENDING"};
test("proportional POST timeout uses exact reference to recover without another charge",async()=>{
 let claimed=false,remote=null,posts=0;
 const claim=async()=>{if(claimed)return false;claimed=true;return true};
 const request=async(path,init)=>{
  if(path.startsWith("/payments?"))return {data:remote?[remote]:[],hasMore:false};
  if(path==="/payments"&&init?.method==="POST"){
   posts++;const body=JSON.parse(init.body);assert.equal(body.value,7);assert.equal(body.externalReference,intent.reference);
   remote=payment;throw Error("timeout after provider commit");
  }
  if(path==="/payments/pay_fixture")return remote;
  assert.fail(path);
 };
 await assert.rejects(issueProportionalPix(request,intent,claim,true),/timeout/);
 assert.equal((await issueProportionalPix(request,intent,claim,true)).id,"pay_fixture");
 assert.equal(posts,1);
});
test("ambiguous references, foreign customer, mismatched cents and below minimum fail without creating payment",async()=>{
 for(const data of [[payment,payment],[{...payment,customer:"cus_other"}],[{...payment,value:8}]]){
  await assert.rejects(issueProportionalPix(async()=>({data,hasMore:false}),intent,async()=>assert.fail("claimed"),true));
 }
 await assert.rejects(issueProportionalPix(async()=>assert.fail("requested"),{...intent,amountCents:499},async()=>true,true),/BILLING_PIX_INTENT/);
});
test("read-only recovery with no remote object cannot create charge",async()=>{
 const result=await issueProportionalPix(async()=>({data:[],hasMore:false}),intent,async()=>assert.fail("claimed"),false);
 assert.equal(result,null);
});
