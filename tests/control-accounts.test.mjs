import {test} from "node:test";
import assert from "node:assert/strict";
import {accountOperation} from "../src/features/control/accounts-contracts.ts";
const target="10000000-0000-4000-8000-000000000001";
test("control action contract rejects short passwords and arbitrary metadata",()=>{
 assert.equal(accountOperation.safeParse({op:"reset_password",target,password:"12345",reason:"Teste seguro"}).success,false);
 assert.equal(accountOperation.safeParse({op:"edit_email",target,email:"a@example.invalid",reason:"Teste seguro",role:"admin"}).success,false);
 assert.equal(accountOperation.safeParse({op:"suspend",target,reason:"Bloqueio teste"}).success,true);
 assert.equal(accountOperation.safeParse({op:"delete",target,reason:""}).success,false);
});


test("exclusão de conta com loja fica disponível e usa desativação segura do Auth",async()=>{
 const {readFile}=await import("node:fs/promises");
 const [view,mutations,advanced]=await Promise.all([
  readFile(new URL("../src/features/control/accounts.tsx",import.meta.url),"utf8"),
  readFile(new URL("../src/features/control/account-mutations.server.ts",import.meta.url),"utf8"),
  readFile(new URL("../src/features/control/advanced-account-actions.tsx",import.meta.url),"utf8"),
 ]);
 assert.doesNotMatch(view,/a==="delete"&&!!selected\.store_id/);
 assert.match(view,/confirmation/);
 assert.match(mutations,/auth\.admin\.deleteUser\(op\.target,true\)/);
 assert.match(mutations,/control_store_status/);
 assert.match(mutations,/published:null/);
 assert.match(mutations,/revoke_sessions/);
 assert.doesNotMatch(advanced,/control_delete_preview/);
});
