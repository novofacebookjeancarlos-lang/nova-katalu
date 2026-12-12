import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {merchantSelfServiceAllowed} from "../src/lib/product-scope.ts";
const read=path=>readFileSync(path,"utf8");
test("manual selection does not enable self-service billing",()=>{
 for(const action of ["ensureStore","lifetimeStatus","lifetimeRequest"])assert.equal(merchantSelfServiceAllowed(action),true);
 for(const action of ["quote","accept","trial","payBundle","recoverBundle","lifetimeApprove"])assert.equal(merchantSelfServiceAllowed(action),false);
});
test("public signup, store identity, selection and canonical guard",()=>{
 assert.match(read("src/routes/acesso.tsx"),/modes\.find\(mode => mode === search\.modo\)/);
 assert.match(read("src/features/onboarding/first-catalog.tsx"),/selection\?\.required/);
 assert.match(read("src/components/merchant.tsx"),/merchant_paid_access/);
 assert.match(read("src/components/merchant.tsx"),/selectionRequired/);
});
test("candidate activation requires live admin verification and creates no billing operation",()=>{
 const sql=read("docs/reconstrucao/eva/manual-lifetime-onboarding.candidate.sql");
 assert.match(sql,/verified_admin_session/);
 assert.match(sql,/VALUES\(sub_id,p_store,q_id,'lifetime',today,NULL,p_actor/);
 assert.doesNotMatch(sql,/INSERT INTO (?:public\.billing_charges|commercial_private\.operations|billing_private\.)/i);
});
