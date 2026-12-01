import { test } from "node:test";
import assert from "node:assert/strict";
import { amountForSalesMode } from "../src/features/platform-subscription/pricing.server.ts";

test("o valor do plano é exclusivo do servidor; loja virtual não lançada não pode cobrar", () => {
  assert.equal(amountForSalesMode("catalog", { MONTHLY_CENTS: "2990" }), 2990);
  assert.equal(amountForSalesMode("catalog", {
    MONTHLY_CENTS: "2990", CATALOG_MONTHLY_CENTS: "3990",
  }), 3990);
  assert.throws(() => amountForSalesMode("storefront", {
    STOREFRONT_MONTHLY_CENTS: "9990",
  }), /não está disponível/);
  assert.throws(() => amountForSalesMode("storefront", {
    STOREFRONT_CHECKOUT_ENABLED: "true",
  }), /não configurado/);
  assert.equal(amountForSalesMode("storefront", {
    STOREFRONT_CHECKOUT_ENABLED: "true", STOREFRONT_MONTHLY_CENTS: "9990",
  }), 9990);
  for (const bad of ["0", "-500", "banana", "149.50"]) {
    assert.throws(() => amountForSalesMode("catalog", { MONTHLY_CENTS: bad }), /inválido/);
  }
  assert.throws(() => amountForSalesMode("undefined", {}), /inválida/);
});
