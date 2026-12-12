import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeDocument, validBillingIdentity } from "../src/features/platform-subscription/billing-document.ts";

test("identidade de cobrança: documento normalizado e sem autorização por metadados", () => {
  assert.equal(normalizeDocument("123.456.789-09"), "12345678909");
  assert.equal(normalizeDocument("12.345.678/0001-95"), "12345678000195");
  assert.equal(validBillingIdentity({
    name: "Loja Aurora", cpfCnpj: "123.456.789-09", email: "cliente@example.test",
  }), true);
  assert.equal(validBillingIdentity({
    name: "A", cpfCnpj: "123.456.789-09", email: "cliente@example.test",
  }), false);
  assert.equal(validBillingIdentity({
    name: "Loja Aurora", cpfCnpj: "123", email: "cliente@example.test",
  }), false);
  assert.equal(validBillingIdentity({
    name: "Loja Aurora", cpfCnpj: "123.456.789-09", email: "invalido",
  }), false);
});
