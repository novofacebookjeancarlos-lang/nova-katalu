import { test } from "node:test";
import assert from "node:assert/strict";
import {readFile,access} from "node:fs/promises";

test("rotas financeiras não acessam banco ou provedor diretamente",async()=>{
 for(const path of ["account","reconcile"]){
  const source=await readFile("src/routes/api.billing."+path+".ts","utf8");
  assert.doesNotMatch(source,/\b(?:adminDb|publicDb|asaas|settle)\s*\(|\.rpc\s*\(|\.from\s*\(/);
  assert.match(source,/features\/platform-subscription\/billing-/);
 }
});
test("reconstrução comercial mantém Roberto como único escritor econômico",async()=>{
 await assert.rejects(access("src/routes/api.billing.start.ts"),{code:"ENOENT"});
 await assert.rejects(access("src/features/platform-subscription/billing-start-api.server.ts"),{code:"ENOENT"});
 const route=await readFile("src/routes/api.commercial.ts","utf8");
 const api=await readFile("src/features/commercial-core/canonical-api.server.ts","utf8");
 const sql=await readFile("docs/reconstrucao/adao/03-commercial-authority.pg17.sql","utf8");
 assert.match(route,/commercialPost/);
 assert.doesNotMatch(route,/billingStart/);
 assert.doesNotMatch(api,/asaas\s*\(|\/subscriptions\/|\/payments\//);
 assert.match(api,/requires_roberto_provider_confirmation/);
 assert.match(sql,/billing_private\.observations/);
 assert.match(sql,/commercial_private\.financial_observations/);
 assert.doesNotMatch(sql,/INSERT INTO billing_private\.observations/);
});
