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
