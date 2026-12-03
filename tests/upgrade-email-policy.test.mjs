import {test} from "node:test";
import assert from "node:assert/strict";
import {upgradeNotice} from "../src/features/platform-subscription/upgrade-email-policy.ts";
test("avisos de upgrade são em PT-BR, preço em reais e CTA somente da plataforma",()=>{
 for(const kind of ["contracted","invoice","late","suspended","reactivated"]){
  const r=upgradeNotice({kind,label:"Domínio próprio",amount:499,dueOn:"2026-12-10"});
  assert.match(r.text,/4,99/);assert.match(r.text,/10\/12\/2026/);assert.match(r.text,/https:\/\/app.kataluu.com.br\//);
  assert.match(r.subject,/Domínio próprio/);
 }
});
