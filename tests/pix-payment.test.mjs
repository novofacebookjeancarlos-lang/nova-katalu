import { test } from "node:test";
import assert from "node:assert/strict";
import { loadPixPayment } from "../src/features/platform-subscription/pix-payment.server.ts";
import { pixExpiresAt } from "../src/features/platform-subscription/pix-payment.ts";

test("checkout Pix consulta a cobrança oficial e só exibe QR aberto da própria assinatura", async () => {
  const code = { encodedImage: "iVBORw0KGgoAAAA", payload: "000201fixture", expirationDate: "2099-01-01 23:59:59" };
  const charge = { id: "pay_one", subscription: "sub_owner", status: "PENDING", value: 29.90,
    dueDate: "2099-01-01", billingType: "PIX" };
  const calls = [];
  const before = process.env.ASAAS_PRODUCTION_KEY;
  process.env.ASAAS_PRODUCTION_KEY = "test";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const { hostname, pathname } = new URL(url);
    assert.equal(hostname, "api.asaas.com");
    assert.equal(init.headers.access_token, "test");
    calls.push(pathname);
    return Response.json(pathname.endsWith("/pixQrCode") ? code : charge);
  };
  try {
    await assert.rejects(() => loadPixPayment("pay_one", "sub_other"));
    assert.deepEqual(calls, ["/v3/payments/pay_one"]);
    await assert.rejects(() => loadPixPayment("pay_one", "sub_owner", 3990), /Cobrança/);
    assert.deepEqual(await loadPixPayment("pay_one", "sub_owner"), {
      ...code, id: "pay_one", amountCents: 2990, dueOn: "2099-01-01",
    });
    code.expirationDate = "2020-01-01 00:00:00";
    await assert.rejects(() => loadPixPayment("pay_one", "sub_owner"));
    assert.equal(pixExpiresAt("2026-12-02 12:00:00"), Date.parse("2026-12-02T15:00:00Z"));
  } finally {
    globalThis.fetch = originalFetch;
    if (before === undefined) delete process.env.ASAAS_PRODUCTION_KEY;
    else process.env.ASAAS_PRODUCTION_KEY = before;
  }
});
