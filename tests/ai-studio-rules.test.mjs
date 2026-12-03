import assert from "node:assert/strict";
import { test } from "node:test";
import { formatCredits, toDisplayCredits } from "../src/features/merchant-ai/contracts.ts";
import { studioIntent } from "../src/features/merchant-ai/studio-rules.ts";

test("routes creative requests without a model call and preserves product registration", () => {
  assert.equal(studioIntent("Crie um banner com minha logo"), "banner");
  assert.equal(studioIntent("Faça uma logomarca para a loja"), "logo");
  assert.equal(studioIntent("Melhora a foto desse produto"), "product");
  assert.equal(studioIntent("Cadastre uma camiseta de R$ 79,90"), undefined);
});

test("the new credit display preserves the value of existing recargas and the minimum", () => {
  assert.equal(toDisplayCredits(10_000), 1200);
  assert.equal(toDisplayCredits(50), 6);
  assert.equal(toDisplayCredits(1), 0.12);
  assert.equal(formatCredits(50, true), "50 créditos");
});
