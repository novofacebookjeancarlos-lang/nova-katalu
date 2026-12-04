import { test } from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("rotas financeiras não acessam banco ou provedor diretamente",async()=>{
 for(const path of ["start","account","reconcile"]){
  const source=await readFile("src/routes/api.billing."+path+".ts","utf8");
  assert.doesNotMatch(source,/\b(?:adminDb|publicDb|asaas|settle)\s*\(|\.rpc\s*\(|\.from\s*\(/);
  assert.match(source,/features\/platform-subscription\/billing-/);
 }
});
test("ativação mantém a admissão e bloqueia serviços não homologados",async()=>{
 const source=await readFile("src/features/platform-subscription/commercial-gateway.server.ts","utf8");
 assert.match(source,/await accountContext\(db,scope.provider.environment,true\)/);
 assert.match(source,/canCreateCommercialQuote/);
});
