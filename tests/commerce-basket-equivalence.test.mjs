import {test} from "node:test";
import assert from "node:assert/strict";
import {canonicalBasket,sameCanonicalBasket} from "../src/features/storefront-checkout/contracts.ts";

const one="40000000-0000-4000-8000-000000000001";
const two="40000000-0000-4000-8000-000000000002";
const requested=[{variant_id:two,quantity:2},{variant_id:one,quantity:1}];
const canonical=canonicalBasket(requested);

test("cotação e checkout compartilham equivalência canônica sem depender da ordem",()=>{
 assert.equal(sameCanonicalBasket(requested,canonical),true);
 assert.equal(sameCanonicalBasket([...requested].reverse(),canonical),true);
 assert.equal(sameCanonicalBasket([{variant_id:one,quantity:2},{variant_id:two,quantity:2}],canonical),false);
 assert.equal(sameCanonicalBasket([{variant_id:two,quantity:2},{variant_id:two,quantity:2}],canonical),false);
});
test("cotação rejeita dados não canônicos, extras e quantidades inválidas",()=>{
 assert.equal(sameCanonicalBasket([{variant_id:one,quantity:0}],canonical),false);
 assert.equal(sameCanonicalBasket([{variant_id:one,quantity:1,stock:999}],canonical),false);
 assert.equal(sameCanonicalBasket(null,canonical),false);
 assert.equal(sameCanonicalBasket("[]",canonical),false);
 assert.equal(sameCanonicalBasket([],canonical),false);
});
