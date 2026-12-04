import {createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {mpRequest,readMerchantPayment,confirmMerchantPayment,recoverStorefrontPix,
  recoverStorefrontPreference,MercadoPagoHttpError,MercadoPagoPreparationError,
  type MercadoPagoPayment,type PurchaseRecord}
  from "./mercadopago.server";
import {mapMercadoPagoPaymentStatus} from "./webhook-security.server";
import {verifyPaymentProof,type AttemptEvidence,type MerchantOrderEvidence,
  type UniqueProviderRecovery} from "./payment-proof";
import {verifiedRefundFacts,RefundEvidenceError} from "./refund-facts";

type InboxRow={
  id:string|number;lease_token:string;environment:"sandbox"|"production";
  merchant_id:string;payment_id:string;attempts:number;
};
type Connection={store_id:string;provider_user_id:string};
class CommerceReconcileIssue extends Error {
  constructor(readonly disposition:"retry"|"waiting_authorization"|"quarantined",
    readonly reason:string){super(reason);}
}
const issue=(state:CommerceReconcileIssue["disposition"],reason:string):never=>{
  throw new CommerceReconcileIssue(state,reason);
};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** Only an active credential for this SAME MP seller may read its old payments. */
async function activeProviderConnection(db:SupabaseClient,merchantId:string,
  environment:InboxRow["environment"]):Promise<Connection>{
  const {data,error}=await db.from("commerce_connections")
    .select("store_id,provider_user_id").eq("provider","mercadopago")
    .eq("provider_user_id",merchantId).eq("environment",environment).limit(2);
  if(error)issue("retry","connection_read");
  if(data===null||data.length===0)
    throw new CommerceReconcileIssue("waiting_authorization","seller_disconnected");
  if(data.length!==1)
    throw new CommerceReconcileIssue("quarantined","ambiguous_merchant_connection");
  return data[0];
}
async function accountHistoryValid(db:SupabaseClient,storeId:string,row:InboxRow){
  const {data,error}=await db.from("storefront_mp_accounts")
    .select("store_id").eq("store_id",storeId).eq("environment",row.environment)
    .eq("merchant_id",row.merchant_id).maybeSingle();
  if(error)issue("retry","account_history_read");
  if(!data)issue("quarantined","historical_merchant_missing");
}
async function recoverBoundPreference(db:SupabaseClient,order:PurchaseRecord,
  attempt:AttemptEvidence,merchantId:string):Promise<AttemptEvidence>{
  if(attempt.preference_id)return attempt;
  if(!attempt.creation_started_at)issue("quarantined","preference_not_created");
  const recovered=await recoverStorefrontPreference(order,merchantId);
  if(recovered===null)
    throw new CommerceReconcileIssue("retry","preference_not_yet_recovered");
  const {data,error}=await db.from("storefront_payment_attempts")
    .update({preference_id:recovered.id,checkout_url:recovered.url})
    .eq("store_id",order.store_id).eq("order_id",order.id).eq("payment_mode","pro")
    .eq("merchant_user_id",merchantId)
    .is("preference_id",null).select("preference_id").maybeSingle();
  if(error)issue("retry","preference_write");
  if(data?.preference_id===recovered.id)return {...attempt,preference_id:recovered.id};
  const {data:current,error:readError}=await db.from("storefront_payment_attempts")
    .select("preference_id").eq("store_id",order.store_id).eq("order_id",order.id).single();
  if(readError||current?.preference_id!==recovered.id)issue("quarantined","preference_conflict");
  return {...attempt,preference_id:recovered.id};
}
async function evidenceForPayment(db:SupabaseClient,row:InboxRow,
  payment:MercadoPagoPayment,order:PurchaseRecord,attempt:AttemptEvidence){
  let merchantOrder:MerchantOrderEvidence|null=null;
  let uniqueRecovery:UniqueProviderRecovery|null=null;
  if(attempt.payment_mode==="pro"){
    const merchantOrderId=String(payment.order?.id??"");
    if(!/^\d{1,24}$/.test(merchantOrderId))
      throw new CommerceReconcileIssue("quarantined","merchant_order_missing");
    merchantOrder=await mpRequest<MerchantOrderEvidence>(order.store_id,
      "/merchant_orders/"+merchantOrderId);
  }else if(attempt.payment_mode==="pix"||attempt.payment_mode==="card"){
    const bound=attempt.payment_mode==="pix"?attempt.pix_payment_id:attempt.card_payment_id;
    if(bound!==String(payment.id)){
      // A different paid ID is potentially a REAL extra charge, not proof of
      // the primary payment. Let strict proof fail and persist unmatched money.
      if(bound!==null)return {merchantOrder,uniqueRecovery};
      const recovered=await recoverStorefrontPix(
        {id:order.id,store_id:order.store_id,total_cents:order.total_cents},
        row.merchant_id,attempt.payment_mode);
      if(!recovered||String(recovered.id)!==String(payment.id))
        return {merchantOrder,uniqueRecovery}; // retains money for audited review
      uniqueRecovery={
        confirmedSingleResult:true,paymentId:String(payment.id),
        orderId:order.id,merchantId:row.merchant_id,mode:attempt.payment_mode,
      };
    }
  }
  return {merchantOrder,uniqueRecovery};
}
async function processOne(db:SupabaseClient,row:InboxRow):Promise<"applied"|"pending">{
  const connection=await activeProviderConnection(db,row.merchant_id,row.environment);
  let payment:MercadoPagoPayment;
  try{payment=await readMerchantPayment(connection.store_id,row.payment_id);}
  catch(error){
    if(error instanceof MercadoPagoHttpError){
      if(error.status===401||error.status===403)
        issue("waiting_authorization","merchant_oauth_revoked");
      if(error.status===404)
        issue(row.attempts>=4?"quarantined":"retry","payment_not_found");
      if(error.status===429||error.status>=500)
        issue("retry","mercadopago_rate_or_outage");
      issue("quarantined","mercadopago_payment_http_error");
    }
    if(error instanceof MercadoPagoPreparationError){
      issue(error.stage==="credentials"?"waiting_authorization":"retry",
        error.stage==="credentials"?"merchant_oauth_expired":"provider_network_or_response");
    }
    throw new CommerceReconcileIssue("retry","provider_unknown_error");
  }
  if(String(payment.id)!==row.payment_id)issue("quarantined","provider_payment_id_mismatch");
  if(String(payment.collector_id)!==row.merchant_id)issue("quarantined","collector_mismatch");
  const orderId=String(payment.external_reference??"");
  if(!uuid.test(orderId))issue("quarantined","order_reference_invalid");
  const {data:order,error:orderError}=await db.from("orders")
    .select("id,store_id,buyer_email,items,total_cents,shipping_cents,discount_cents")
    .eq("id",orderId).eq("store_id",connection.store_id)
    .eq("channel","online").maybeSingle();
  if(orderError)throw new CommerceReconcileIssue("retry","order_read");
  if(order===null||!Array.isArray(order.items))
    throw new CommerceReconcileIssue("quarantined","order_not_found");
  await accountHistoryValid(db,order.store_id,row);
  const {data:store,error:storeError}=await db.from("stores")
    .select("slug").eq("id",order.store_id).maybeSingle();
  if(storeError||store===null)
    throw new CommerceReconcileIssue("retry","store_read");
  const {data:storedAttempt,error:attemptError}=await db.from("storefront_payment_attempts")
    .select("payment_mode,creation_started_at,preference_id,pix_payment_id,card_payment_id,merchant_user_id,provider_environment")
    .eq("store_id",order.store_id).eq("order_id",order.id).maybeSingle();
  if(attemptError)issue("retry","attempt_read");
  if(storedAttempt===null)
    throw new CommerceReconcileIssue("quarantined","attempt_missing");
  let attempt=storedAttempt as AttemptEvidence;
  if(attempt.merchant_user_id!==row.merchant_id||
     attempt.provider_environment!==row.environment)
    issue("quarantined","merchant_snapshot_mismatch");
  const purchase:PurchaseRecord={
    ...order,store_slug:store.slug,total_cents:Number(order.total_cents),
    shipping_cents:Number(order.shipping_cents),discount_cents:Number(order.discount_cents),
  };
  let amount:number;
  try{amount=confirmMerchantPayment(payment,purchase,row.merchant_id,row.environment);}
  catch{throw new CommerceReconcileIssue("quarantined","merchant_amount_or_environment_mismatch");}
  if(attempt.payment_mode==="pro"){
    try{attempt=await recoverBoundPreference(db,purchase,attempt,row.merchant_id);}
    catch(error){
      if(error instanceof CommerceReconcileIssue)throw error;
      issue("retry","preference_recovery_error");
    }
  }
  let evidence:Awaited<ReturnType<typeof evidenceForPayment>>;
  try{evidence=await evidenceForPayment(db,row,payment,purchase,attempt);}
  catch(error){
    if(error instanceof CommerceReconcileIssue)throw error;
    throw new CommerceReconcileIssue("retry","payment_evidence_provider");
  }
  const proof=verifyPaymentProof({
    payment,attempt,orderId:order.id,totalCents:amount,merchantId:row.merchant_id,
    environment:row.environment,...evidence,
  });
  if(proof.valid===false){
    // Confirmed provider money with a second payment ID is never discarded.
    // Record for supervised reconciliation without changing inventory or orders.
    if(["unbound_payment","payment_not_in_order"].includes(proof.reason) &&
       ["approved","partially_refunded","refunded","charged_back"].includes(payment.status)){
      const {error:unmatchedError}=await db.rpc("storefront_mp_record_unmatched",{
        p_environment:row.environment,p_merchant_id:row.merchant_id,
        p_payment_id:row.payment_id,p_store_id:order.store_id,
        p_order_id:order.id,p_amount:Number(order.total_cents),
        p_status:payment.status,p_reason:proof.reason,
      });
      if(unmatchedError)issue("retry","unmatched_payment_persistence");
    }
    throw new CommerceReconcileIssue("quarantined","proof_"+proof.reason);
  }
  {
    const {data:linked,error:linkError}=await db.rpc("storefront_mp_bind_payment",{
      p_job:row.id,p_lease:row.lease_token,
      p_store_id:order.store_id,p_order_id:order.id,
      p_payment_id:proof.paymentId,p_mode:attempt.payment_mode,
    });
    if(linkError||linked!==true)issue("quarantined","payment_link_conflict");
  }
  let refundFacts:ReturnType<typeof verifiedRefundFacts>;
  try{
    // Payment snapshots can omit the refund array. Read provider refund ledger
    // with the verified historical seller token, never infer partial from labels.
    let providerRefunds=payment.refunds;
    if(providerRefunds==null&&
      (payment.status==="refunded"||payment.status==="partially_refunded"||
       payment.status_detail==="partially_refunded")){
      providerRefunds=await mpRequest<MercadoPagoPayment["refunds"]>(
        order.store_id,"/v1/payments/"+encodeURIComponent(String(payment.id))+"/refunds");
    }
    refundFacts=verifiedRefundFacts(providerRefunds,amount,payment.status,payment.status_detail);
  }catch(error){
    if(error instanceof MercadoPagoHttpError||error instanceof MercadoPagoPreparationError)
      throw new CommerceReconcileIssue("retry","provider_refund_evidence_unavailable");
    throw new CommerceReconcileIssue("quarantined",
      error instanceof RefundEvidenceError?error.message:"refund_evidence_unavailable");
  }
  // Prefer the verified refund facts over a stale/ambiguous status_detail.
  const outcome=refundFacts.approvedCents===amount?"refunded":
    refundFacts.approvedCents>0?"partially_refunded":
      mapMercadoPagoPaymentStatus(payment.status,payment.status_detail);
  const eventKey="mp:"+createHash("sha256").update([
    proof.paymentId,payment.status,payment.date_last_updated??"",String(payment.transaction_amount)
  ].join("|")).digest("hex");
  const {data:applied,error:applyError}=await db.rpc("storefront_mp_apply_verified",{
    p_job:row.id,p_lease:row.lease_token,
    p_environment:row.environment,p_merchant_id:row.merchant_id,p_payment_id:proof.paymentId,
    p_store_id:order.store_id,p_order_id:order.id,p_amount:amount,
    p_provider_updated_at:payment.date_last_updated??null,
    p_refunds:refundFacts.facts,
    p_outcome:outcome,p_event_key:eventKey,
  });
  if(applyError||typeof applied!=="string")issue("retry","economic_effect_retry");
  if(applied==="lease_lost")issue("retry","lease_lost");
  // Atomic SQL apply closes the lease on durable financial states.
  // Pending observations remain queued for another provider GET.
  return outcome==="pending"?"pending":"applied";
}
/** Claim only one job per worker, immediately before provider IO. */
export async function reconcileMerchantPaymentNotifications(
  db:SupabaseClient,limit=10,
):Promise<{claimed:number;done:number;retry:number;quarantined:number;waitingAuthorization:number;leaseLost:number;failed:number}>{
  const maxJobs=Math.max(1,Math.min(20,Math.floor(limit)));
  const result={claimed:0,done:0,retry:0,quarantined:0,waitingAuthorization:0,leaseLost:0,failed:0};
  const deadline=Date.now()+45_000;
  let tickets=0;
  const worker=async()=>{
    while(tickets<maxJobs&&Date.now()<deadline){
      tickets++;
      let rows:InboxRow[];
      try{
        const {data,error}=await db.rpc("storefront_mp_claim",{p_limit:1});
        if(error||!Array.isArray(data))throw new Error("MP_CLAIM_UNAVAILABLE");
        if(!data.length)return;
        rows=data as InboxRow[];
      }catch{result.failed++;return;}
      const row=rows[0];
      if(!row||typeof row.lease_token!=="string"||
         !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(row.lease_token)||
         !/^[1-9][0-9]*$/.test(String(row.id))){
        result.failed++;return;
      }
      result.claimed++;
      let state:"retry"|"quarantined"|"waiting_authorization"="retry";
      let reason="unexpected_error";
      try{
        const outcome=await processOne(db,row);
        if(outcome==="pending")result.retry++; // fenced SQL requeued it
        else result.done++;                    // fenced SQL settled AND completed it
        continue;
      }catch(error){
        if(error instanceof CommerceReconcileIssue){
          state=error.disposition;reason=error.reason;
        }
      }
      try{
        const {data:saved,error}=await db.rpc("storefront_mp_finish",{
          p_id:row.id,p_token:row.lease_token,p_state:state,p_reason:reason,
        });
        if(error||saved!==true){
          result.leaseLost++; // expired/changed lease: never fabricate completion
          continue;
        }
        if(state==="waiting_authorization")result.waitingAuthorization++;
        else if(state==="quarantined")result.quarantined++;
        else result.retry++;
      }catch{result.failed++;} // continue independent jobs
    }
  };
  await Promise.all([worker(),worker()]);
  return result;
}
