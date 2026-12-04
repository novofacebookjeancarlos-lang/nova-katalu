import {test} from "node:test";
import assert from "node:assert/strict";
import {cancelUnpaidContract} from "../src/features/control/delete-store-provider.ts";
const contract={id:"contract",kind:"plan",store_id:"shop",provider_id:"sub_test",customer_ref:"cus_test",provider_environment:"sandbox"};
function fake({status="PENDING",reference="vitrina-shop",deleted=false,afterStatus="DELETED"}={}){
 let removed=deleted,calls=[];
 const request=async(path,init)=>{
  calls.push([path,init?.method]);
  if(path.startsWith("/subscriptions?"))return {data:[{id:"sub_test",customer:"cus_test",externalReference:reference,deleted:removed}],hasMore:false};
  if(path.includes("/payments?"))return {data:[{subscription:"sub_test",status:removed?afterStatus:status}],hasMore:false};
  if(init?.method==="DELETE"){removed=true;return {id:"sub_test",deleted:true};}
  throw Error("unexpected");
 };
 return {request,calls};
}
test("cancels unpaid subscription and verifies result",async()=>{
 const f=fake();await cancelUnpaidContract(contract,f.request);
 assert.equal(f.calls.filter(x=>x[1]==="DELETE").length,1);
});
test("retry never deletes an already removed subscription",async()=>{
 const f=fake({deleted:true});await cancelUnpaidContract(contract,f.request);
 assert.equal(f.calls.filter(x=>x[1]==="DELETE").length,0);
});
test("refuses paid history and mismatched tenant before cancellation",async()=>{
 for(const options of [{status:"RECEIVED"},{reference:"vitrina-other"}]){
  const f=fake(options);await assert.rejects(cancelUnpaidContract(contract,f.request));
  assert.equal(f.calls.filter(x=>x[1]==="DELETE").length,0);
 }
});
test("refuses to finish if remote payment remains unresolved",async()=>{
 const f=fake({afterStatus:"RECEIVED"});await assert.rejects(cancelUnpaidContract(contract,f.request));
});
