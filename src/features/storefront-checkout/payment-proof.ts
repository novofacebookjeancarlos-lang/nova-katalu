/** Pure proof obligations for a Mercado Pago payment before settlement. */
export type Mode="pro"|"pix"|"card";
export type Environment="production"|"sandbox";
export type ProofReason=
  "payment_id"|"order_reference"|"merchant"|"environment"|"currency"|"amount"|
  "mode"|"missing_attempt"|"unbound_payment"|"missing_preference"|"merchant_order"|"payment_not_in_order";

export interface PaymentEvidence {
 id:string|number; external_reference:string|null; collector_id:string|number;
 transaction_amount:number; currency_id?:string; live_mode?:boolean;
 payment_method_id?:string; payment_type_id?:string;
 order?:{id?:string|number;type?:string};
}
export interface AttemptEvidence {
 payment_mode:Mode; creation_started_at:string|null;
 preference_id:string|null; pix_payment_id:string|null; card_payment_id:string|null;
 merchant_user_id:string|null; provider_environment:Environment|null;
}
export interface MerchantOrderEvidence {
 id:string|number; preference_id?:string|null; external_reference?:string|null;
 payments?:Array<{id:string|number}>;
}
export interface UniqueProviderRecovery {
 paymentId:string; confirmedSingleResult:true; orderId:string;
 merchantId:string; mode:"pix"|"card";
}
export interface PaymentProofInput {
 payment:PaymentEvidence; attempt:AttemptEvidence|null;
 orderId:string; totalCents:number; merchantId:string; environment:Environment;
 merchantOrder?:MerchantOrderEvidence|null;
 uniqueRecovery?:UniqueProviderRecovery|null;
}
export type ProofResult={valid:true;paymentId:string;mode:Mode}|{valid:false;reason:ProofReason};
const fail=(reason:ProofReason):ProofResult=>({valid:false,reason});
const idRx=/^\d{1,24}$/;
export function verifyPaymentProof(v:PaymentProofInput):ProofResult {
  const p=v.payment, paymentId=String(p.id);
  if(!idRx.test(paymentId))return fail("payment_id");
  if(p.external_reference!==v.orderId)return fail("order_reference");
  if(!v.merchantId||String(p.collector_id)!==v.merchantId)return fail("merchant");
  // An absent live_mode is not positive proof of provider environment.
  if(typeof p.live_mode!=="boolean"||p.live_mode!==(v.environment==="production"))
    return fail("environment");
  if(p.currency_id!=="BRL")return fail("currency");
  if(!Number.isSafeInteger(v.totalCents)||v.totalCents<=0||!Number.isFinite(p.transaction_amount)||
     Math.round(p.transaction_amount*100)!==v.totalCents||
     Math.abs(p.transaction_amount*100-v.totalCents)>0.000001)return fail("amount");
  const a=v.attempt;
  if(!a)return fail("missing_attempt");
  if(a.merchant_user_id!==v.merchantId||a.provider_environment!==v.environment)return fail("merchant");
  const mode=a.payment_mode;
  if(mode==="pro"){
    if(!a.preference_id)return fail("missing_preference");
    const order=v.merchantOrder;
    if(!p.order?.id||!order||String(p.order.id)!==String(order.id)||
       order.preference_id!==a.preference_id ||
       order.external_reference!==v.orderId)
      return fail("merchant_order");
    if(!order.payments?.some(x=>String(x.id)===paymentId))return fail("payment_not_in_order");
    return {valid:true,paymentId,mode};
  }
  if(!a.creation_started_at)return fail("unbound_payment");
  if(mode==="pix"&&p.payment_method_id!=="pix")return fail("mode");
  if(mode==="card"&&!["credit_card","debit_card","prepaid_card"].includes(p.payment_type_id??""))
    return fail("mode");
  if(mode!=="pix"&&mode!=="card")return fail("mode");
  const bound=mode==="pix"?a.pix_payment_id:a.card_payment_id;
  if(bound===paymentId)return {valid:true,paymentId,mode};
  // Recovery is permitted only after an independent, single-result provider
  // search for the same order, same merchant and same payment modality.
  const recovery=v.uniqueRecovery;
  if(bound===null&&recovery?.confirmedSingleResult===true&&
     recovery.paymentId===paymentId&&recovery.orderId===v.orderId&&
     recovery.merchantId===v.merchantId&&recovery.mode===mode)
    return {valid:true,paymentId,mode};
  return fail("unbound_payment");
}
