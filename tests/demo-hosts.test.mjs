import assert from "node:assert/strict";
import { test } from "node:test";
import { publicStoreDomain, resolveHost, validStoreSlug } from "../src/lib/host-routing.ts";

test("subdomínios públicos carregam as três demos e ficam reservados", () => {
  for (const [subdomain, slug] of [
    ["demo-vitrine2","~vitrine2"], ["demo-moda", "~colecoes"], ["demo-classico", "~classico"],
  ]) {
    assert.deepEqual(resolveHost(`${subdomain}.${publicStoreDomain}`, publicStoreDomain), { kind: "store", slug });
    assert.equal(validStoreSlug(subdomain), false);
  }
  for(const retired of ["demo-suplementos","demo-tenis","demo-beleza","demo-geral"]){
    assert.equal(validStoreSlug(retired),false);
    assert.deepEqual(resolveHost(`${retired}.${publicStoreDomain}`,publicStoreDomain),{kind:"invalid"});
  }
  assert.deepEqual(resolveHost("atelie.kataluu.com.br", publicStoreDomain), { kind: "store", slug: "atelie" });
  assert.deepEqual(resolveHost("demo-moda.example.com", publicStoreDomain), { kind: "preview" });
});
