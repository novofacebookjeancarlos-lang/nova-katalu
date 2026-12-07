import test from "node:test";
import assert from "node:assert/strict";
import {commercialOfferName,commercialPaymentStatusLabel} from "../src/features/commercial-ui/contracts.ts";
test("status do pagamento e oferta são amigáveis e centralizados",()=>{
 assert.equal(commercialPaymentStatusLabel("RECEIVED"),"Pago");
 assert.equal(commercialPaymentStatusLabel("CONFIRMED"),"Confirmado");
 assert.equal(commercialPaymentStatusLabel("PENDING"),"Aguardando pagamento");
 assert.equal(commercialPaymentStatusLabel("OVERDUE"),"Vencido");
 assert.equal(commercialPaymentStatusLabel("REFUNDED"),"Estornado");
 assert.equal(commercialOfferName("plan.storefront.base"),"Loja virtual");
 assert.equal(commercialOfferName("plan.catalog.base"),"Catálogo");
 assert.equal(commercialPaymentStatusLabel("some_future_code"),"Em análise");
 assert.equal(commercialOfferName("unknown.offer"),"Serviço contratado");
});
