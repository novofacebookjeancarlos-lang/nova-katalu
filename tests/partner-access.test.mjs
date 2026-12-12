import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {merchantSelfServiceAllowed} from "../src/lib/product-scope.ts";
test("parcerias preservam identidade e cancelamento, sem venda ou teste público",()=>{
 for(const action of ["ensureStore","lifetimeStatus","lifetimeRequest","cancel","cancelPlan","cancelTrialBilling"]) assert.equal(merchantSelfServiceAllowed(action),true);
 for(const action of ["trial","quote","accept","catalog","state","payBundle","recoverBundle","quoteDetails",undefined,""]) assert.equal(merchantSelfServiceAllowed(action),false);
});
test("painel sem contratação, com recuperação de senha",()=>{
 for(const path of ["components/merchant","components/merchant/navigation","components/merchant/products","components/merchant/product-form","components/remote-settings-shell","features/auth/access","features/onboarding/first-catalog"]){
  const source=readFileSync("src/"+path+".tsx","utf8");
  assert.doesNotMatch(source,/href="\/checkout|to="\/checkout|Meu plano/);
  if(path==="features/auth/access")assert.match(source,/modo=recuperar/);
 }
});
