import { test } from "node:test";
import assert from "node:assert/strict";
import { validPixQr } from "../src/features/platform-subscription/pix-payment.ts";
test("QR compartilhado rejeita dados inválidos e expirados",()=>{
 const now=Date.parse("2026-12-04T12:00:00Z");
 const qr={encodedImage:"iVBORw0KGgoAAAA=",payload:"000201fixture",expirationDate:"2026-12-04T12:10:00Z"};
 assert.equal(validPixQr(qr,now),true);
 for(const patch of [{encodedImage:"not-png"},{payload:"invalid"},{expirationDate:"2026-12-04T12:00:00Z"},{expirationDate:"invalid"},{encodedImage:"iVBORw0KGgo"+"a".repeat(500000)}])assert.equal(validPixQr({...qr,...patch},now),false);
 assert.equal(validPixQr(null,now),false);
});
