/** Boundary for Adão. Financial facts are not authorization decisions. */
export type Money={cents:number;currency:"BRL"};
export type CoveragePeriod={start:string;endExclusive:string};
export type FinancialStatus =
 "pending"|"overdue"|"risk_analysis"|"confirmed"|"received"|"refund_requested"|"refund_processing"|
 "partially_refunded"|"refunded"|"chargeback_requested"|"disputed"|"dispute_won_pending_credit"|
 "canceled"|"manual_receipt"|"unknown";
export type ContractTerms={
 storeId:string;accountId:string;environment:"sandbox"|"production";contractId:string;
 offerId:string;quoteId:string;priceVersion:string;operationId:string;idempotencyKey:string;
 externalReference:string;price:Money;
 cadence:"monthly"|"annual"|"one_off";method:"pix_monthly"|"recurring_card"|"automatic_pix"|"pix_one_off";
};
export type FinancialFact={
 terms:ContractTerms;chargeId:string;observationId:string;observedAt:string;state:FinancialStatus;
 original:Money;confirmed:Money|null;returned:Money|null;coverage:CoveragePeriod|null;
 source:"verified_provider_read";reconciliation:"applied"|"review";
};
export interface FinancialFactConsumer {observe(fact:FinancialFact):Promise<void>}
export interface RecurrenceProvider {
 readonly method:ContractTerms["method"];
 recover(terms:ContractTerms):Promise<{providerContractId:string}|null>;
 // Creation intentionally not exposed to callers until separate modality homologation.
}
export function classifyFinancialStatus(raw:string):FinancialStatus {
 switch(raw){
  case "PENDING":return "pending";
  case "OVERDUE":return "overdue";
  case "AWAITING_RISK_ANALYSIS":return "risk_analysis";
  case "CONFIRMED":return "confirmed";
  case "RECEIVED":return "received";
  case "REFUND_REQUESTED":return "refund_requested";
  case "REFUND_IN_PROGRESS":return "refund_processing";
  case "PARTIALLY_REFUNDED":return "partially_refunded";
  case "REFUNDED":return "refunded";
  case "CHARGEBACK_REQUESTED":return "chargeback_requested";
  case "CHARGEBACK_DISPUTE":return "disputed";
  case "AWAITING_CHARGEBACK_REVERSAL":return "dispute_won_pending_credit";
  case "DELETED":return "canceled";
  case "RECEIVED_IN_CASH":return "manual_receipt";
  default:return "unknown";
 }
}
function validDate(d:string){
 return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
}
/** Evidence for one contract/date only; does not extend through gaps or reactivate a contract. */
export type ContractAccessLifecycle = Readonly<{
 renewalDisabled:boolean; terminationEffectiveOn:string|null; administrativelySuspended:boolean;
}>;
export function verifiedCoverageAt(facts:readonly FinancialFact[],contractId:string,day:string,
 lifecycle:ContractAccessLifecycle):FinancialFact|null {
 // Canceling future renewals does not invalidate already purchased time.
 if(!validDate(day)||lifecycle.administrativelySuspended||
    (lifecycle.terminationEffectiveOn!==null&&(!validDate(lifecycle.terminationEffectiveOn)||day>=lifecycle.terminationEffectiveOn)))return null;
 const newest=new Map<string,FinancialFact>();
 for(const fact of facts){
  if(fact.terms.contractId!==contractId||!Number.isFinite(Date.parse(fact.observedAt)))continue;
  const old=newest.get(fact.chargeId);
  // An ambiguous same-time conflicting observation fails closed.
  if(!old||Date.parse(fact.observedAt)>Date.parse(old.observedAt))newest.set(fact.chargeId,fact);
  else if(Date.parse(fact.observedAt)===Date.parse(old.observedAt)&&JSON.stringify(old)!==JSON.stringify(fact))
    newest.set(fact.chargeId,{...fact,reconciliation:"review"});
 }
 for(const fact of newest.values()){
  const c=fact.coverage;
  if(fact.reconciliation==="applied"&&(fact.state==="confirmed"||fact.state==="received")&&
     fact.confirmed?.currency==="BRL"&&fact.confirmed.cents===fact.original.cents&&
     fact.original.cents>0&&Number.isSafeInteger(fact.original.cents)&&fact.returned?.cents===0&&
     c&&validDate(c.start)&&validDate(c.endExclusive)&&c.start<c.endExclusive&&c.start<=day&&day<c.endExclusive)return fact;
 }
 return null;
}
