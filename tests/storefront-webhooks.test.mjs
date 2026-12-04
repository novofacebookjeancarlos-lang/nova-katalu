import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { validateMercadoPagoWebhook, mapMercadoPagoPaymentStatus } from "../src/features/storefront-checkout/webhook-security.server.ts";
import { brlToCents, canonicalBasket, validMercadoPagoCheckoutUrl, quoteRequestSchema } from "../src/features/storefront-checkout/contracts.ts";

const secret="secret-super-test-only-0123456789";
const ts="1742505638683";
const requestId="eed6e13f-b16f-4ce0-8c8e-f63a20e03a78";
const dataId="ORD012345";
function validSignature() {
  const manifest="id:"+dataId.toLowerCase()+";request-id:"+requestId+";ts:"+ts+";";
  const hmac=createHmac("sha256",secret).update(manifest).digest("hex");
  return "ts="+ts+",v1="+hmac;
}
test("webhook Mercado Pago valida HMAC e evita falsificação de ID", () => {
  const signature=validSignature();
  assert.equal(validateMercadoPagoWebhook(signature,requestId,dataId,secret),true);
  assert.equal(validateMercadoPagoWebhook(signature,requestId,"ORD999999",secret),false);
  assert.equal(validateMercadoPagoWebhook(signature,requestId+"modified",dataId,secret),false);
  assert.equal(validateMercadoPagoWebhook(signature,requestId,dataId,"outro-secret-super-teste-012345"),false);
  assert.equal(validateMercadoPagoWebhook(null,requestId,dataId,secret),false);
  assert.equal(validateMercadoPagoWebhook("ts=1,v1="+ "0".repeat(64),requestId,dataId,secret),false);
  assert.equal(validateMercadoPagoWebhook(signature,requestId,dataId,undefined),false);
});
test("pagamento desconhecido nunca é marcado como aprovado", () => {
  assert.equal(mapMercadoPagoPaymentStatus("approved"),"paid");
  assert.equal(mapMercadoPagoPaymentStatus("refunded"),"refunded");
  assert.equal(mapMercadoPagoPaymentStatus("rejected"),"failed");
  assert.equal(mapMercadoPagoPaymentStatus("charged_back"),"disputed");
  assert.equal(mapMercadoPagoPaymentStatus(undefined),"pending");
});
test("validação de centavos e URLs externas", () => {
  assert.equal(brlToCents("19.95"),1995);
  assert.equal(brlToCents("19"),1900);
  assert.equal(brlToCents(19.95),1995);
  assert.throws(()=>brlToCents("-1"),/inválido/);
  assert.throws(()=>brlToCents("1.234"),/inválido/);
  assert.throws(()=>brlToCents("1e5"),/inválido/);
  assert.equal(validMercadoPagoCheckoutUrl("https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1"),
    "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1");
  assert.throws(()=>validMercadoPagoCheckoutUrl("https://www.mercadopago.com.br.evil.example/"),/inválido/);
  assert.throws(()=>validMercadoPagoCheckoutUrl("javascript:alert(1)"),/inválido/);
});
test("carrinho de checkout exige IDs e quantidades únicos", () => {
  const id="40000000-0000-4000-8000-000000000011";
  const valid={slug:"loja-teste",destinationCep:"74000000",requestKey:"50000000-0000-4000-8000-000000000011",
    basket:[{variant_id:id,quantity:1}]};
  assert.equal(quoteRequestSchema.safeParse(valid).success,true);
  assert.equal(quoteRequestSchema.safeParse({...valid,basket:[valid.basket[0],valid.basket[0]]}).success,false);
  assert.equal(quoteRequestSchema.safeParse({...valid,destinationCep:"74000-000"}).success,false);
  assert.deepEqual(canonicalBasket(valid.basket),valid.basket);
});

test("webhook processes existing payment even when new sales are stopped, but not across environments", async () => {
  const { canProcessExistingPayment }=await import("../src/features/storefront-checkout/webhook-security.server.ts");
  assert.equal(canProcessExistingPayment({ environment:"production",enabled:false },"production"),true);
  assert.equal(canProcessExistingPayment({ environment:"sandbox",enabled:false },"production"),false);
  assert.equal(canProcessExistingPayment(null,"production"),false);
});
test("Mercado Pago payment must belong to a durable mode-specific attempt",async()=>{
  const {paymentMatchesAttempt}=await import("../src/features/storefront-checkout/webhook-security.server.ts");
  const paymentId="12345678";
  const base={payment_mode:"pix",preference_id:null,creation_started_at:"2026-12-04T12:00:00Z",pix_payment_id:null,card_payment_id:null};
  assert.equal(paymentMatchesAttempt(null,paymentId,{payment_method_id:"pix"}),false);
  assert.equal(paymentMatchesAttempt(base,paymentId,{payment_method_id:"pix"}),false);
  assert.equal(paymentMatchesAttempt({...base,pix_payment_id:paymentId},paymentId,{payment_method_id:"pix"}),true);
  assert.equal(paymentMatchesAttempt({...base,pix_payment_id:"999"},paymentId,{payment_method_id:"pix"}),false);
  assert.equal(paymentMatchesAttempt(base,paymentId,{payment_method_id:"visa",payment_type_id:"credit_card"}),false);
  assert.equal(paymentMatchesAttempt({...base,creation_started_at:null},paymentId,{payment_method_id:"pix"}),false);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"card"},paymentId,{payment_type_id:"credit_card"}),false);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"card",card_payment_id:paymentId},paymentId,{payment_type_id:"credit_card"}),true);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"card",card_payment_id:"999"},paymentId,{payment_type_id:"credit_card"}),false);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"pro"},paymentId,{}),false);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"pro",creation_started_at:null},paymentId,{}),false);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"pro",preference_id:"pref123"},paymentId,{}),false);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"pro",preference_id:"pref123"},paymentId,{}, {preferenceId:"pref123",merchantOrderPaymentIds:[paymentId]}),true);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"pro",preference_id:"pref123"},paymentId,{}, {preferenceId:"other",merchantOrderPaymentIds:[paymentId]}),false);
  assert.equal(paymentMatchesAttempt({...base,payment_mode:"other"},paymentId,{}),false);
  assert.equal(paymentMatchesAttempt(base,"fake",{}),false);
});
