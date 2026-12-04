import test from "node:test";
import assert from "node:assert/strict";
import { pixPaymentPayload, pendingPixDisplay } from "../src/features/storefront-checkout/pix-contract.ts";

const order = {
  id: "a1100000-0000-4000-8000-000000000001", buyer_email: "buyer@example.test",
  total_cents: 21500, shipping_cents: 1500, discount_cents: 1000,
  items: [{ quantity: 2, price_cents: 10500 }],
};
const document = { type: "CPF", number: "12345678901" };
const base = "https://example.test";
const payload = (overrides = {}) => pixPaymentPayload({ ...order, ...overrides }, document, base);

test("Pix amount comes from persisted items, freight and discount", () => {
  const p = payload({ transaction_amount: 1, price: 1 });
  assert.equal(p.transaction_amount, 215);
  assert.equal(p.external_reference, order.id);
  assert.equal(p.payment_method_id, "pix");
  assert.equal(p.notification_url, base + "/api/storefront/mp-webhook");
  assert.equal("price" in p, false);
});
test("inconsistent total, shipping, discount or quantities fail closed", () => {
  for (const change of [
    { total_cents: 1 }, { shipping_cents: -1 }, { shipping_cents: 0 },
    { discount_cents: 50000 }, { discount_cents: 0 },
    ...[-1, 0, 1.5, 1000, 3].map(quantity => ({ items: [{ quantity, price_cents: 10500 }] })),
    { items: [{ quantity: 2, price_cents: 1 }] },
    { items: [{ quantity: 2, price_cents: 1.5 }] },
    { items: [{ quantity: 999, price_cents: 2147483647 }] },
  ]) assert.throws(() => payload(change));
});
test("invalid buyer document and callback URL are rejected", () => {
  assert.throws(() => pixPaymentPayload(order, { type: "CPF", number: "1" }, base));
  assert.throws(() => pixPaymentPayload(order, { type: "PASSPORT", number: "12345678901" }, base));
  assert.throws(() => pixPaymentPayload(order, document, "http://example.test"));
});
test("only pending Pix display fields leave the adapter", () => {
  const p = { id: 123, status: "pending", payment_method_id: "pix",
    date_of_expiration: "2026-12-05T13:00:00Z", secret: "never return",
    point_of_interaction: { transaction_data: { qr_code: "000201123456789012345678", qr_code_base64: "iVBORw0KGgoAAA==" } } };
  assert.deepEqual(pendingPixDisplay(p), { paymentId: "123", qrCode: p.point_of_interaction.transaction_data.qr_code,
    qrCodeBase64: "iVBORw0KGgoAAA==", expiresAt: p.date_of_expiration });
  assert.throws(() => pendingPixDisplay({ ...p, status: "approved" }));
  assert.throws(() => pendingPixDisplay({ ...p, payment_method_id: "visa" }));
  assert.throws(() => pendingPixDisplay({ ...p, date_of_expiration: "invalid" }));
  assert.throws(() => pendingPixDisplay({ ...p, point_of_interaction: { transaction_data: { qr_code: "000201123456789012345678", qr_code_base64: "<svg>" } } }));
});

import {cardPaymentPayload,cardDataSchema,cardChallenge} from "../src/features/storefront-checkout/card-contract.ts";
test("card accepts token only and enforces authoritative total and installments",()=>{
 const order={id:"a1100000-0000-4000-8000-000000000001",buyer_email:"buyer@example.test",total_cents:21500,shipping_cents:1500,discount_cents:1000,items:[{quantity:2,price_cents:10500}],maxInstallments:3};
 const card={token:"test_card_token_1234",paymentMethodId:"visa",installments:3,document:{type:"CPF",number:"12345678901"}};
 const result=cardPaymentPayload(order,card,"https://example.test");
 assert.equal(result.transaction_amount,215);
 assert.equal(result.three_d_secure_mode,"optional");
 assert.equal(result.payment_method_id,"visa");
 assert.throws(()=>cardPaymentPayload(order,{...card,installments:4},"https://example.test"));
 assert.throws(()=>cardPaymentPayload({...order,total_cents:1},card,"https://example.test"));
 assert.equal(cardDataSchema.safeParse({...card,transaction_amount:1}).success,false);
 assert.equal(cardDataSchema.safeParse({...card,card_number:"4111111111111111"}).success,false);
});
test("3DS only accepts a provider challenge with HTTPS",()=>{
 const payment={id:123,status:"pending",status_detail:"pending_challenge",three_ds_info:{external_resource_url:"https://example.test/challenge",creq:"YWJj"}};
 assert.equal(cardChallenge(payment).paymentId,"123");
 assert.equal(cardChallenge({...payment,status:"approved"}),undefined);
 assert.throws(()=>cardChallenge({...payment,three_ds_info:{...payment.three_ds_info,external_resource_url:"javascript:alert(1)"}}));
});
