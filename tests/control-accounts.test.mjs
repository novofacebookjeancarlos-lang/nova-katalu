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

test("sandbox operations require explicit confirmation, exact positive amount and provider ID",()=>{
 const op={op:"sandbox_confirm",payment:"pay_fixture",reason:"Teste de pagamento",confirmed:true,expectedAmountCents:1490};
 assert.equal(accountOperation.safeParse(op).success,true);
 for(const patch of [{confirmed:false},{payment:"../payments"},{expectedAmountCents:0},{expectedAmountCents:1.5},{status:"RECEIVED"},{environment:"production"},{actor:target}])
  assert.equal(accountOperation.safeParse({...op,...patch}).success,false);
});
