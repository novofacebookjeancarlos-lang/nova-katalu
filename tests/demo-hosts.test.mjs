import assert from "node:assert/strict";
import { test } from "node:test";
import { publicStoreDomain, resolveHost, validStoreSlug } from "../src/lib/host-routing.ts";

test("subdomínios públicos carregam as cinco demos e ficam reservados", () => {
  for (const [subdomain, slug] of [
    ["demo-suplementos", "~fitness"], ["demo-moda", "~colecoes"], ["demo-tenis", "~sneakers"],
    ["demo-beleza", "~rituais"], ["demo-geral", "~geral"],
  ]) {
    assert.deepEqual(resolveHost(`${subdomain}.${publicStoreDomain}`, publicStoreDomain), { kind: "store", slug });
    assert.equal(validStoreSlug(subdomain), false);
  }
  assert.deepEqual(resolveHost("atelie.kataluu.com.br", publicStoreDomain), { kind: "store", slug: "atelie" });
  assert.deepEqual(resolveHost("demo-moda.example.com", publicStoreDomain), { kind: "preview" });
});
