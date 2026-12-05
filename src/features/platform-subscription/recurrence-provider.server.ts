import {centsFromAsaas} from "./asaas-snapshot.ts";
import {assertCompleteInvoicePage} from "./asaas-verified-payment.ts";
type Requester=<T>(path:string,init?:RequestInit)=>Promise<T>;
type Remote={id:string;customer:string;externalReference:string;status:string;cycle:string;billingType:string;value:number;nextDueDate:string};
type Invoice={id:string;subscription:string;customer:string;dueDate:string;status:string;value:number};
export type RecurrenceIntent={subscriptionId:string;customerId:string;shopId:string;previousCents:number;nextCents:number;dueOn:string};
function verify(r:Remote,intent:RecurrenceIntent){
 if(r.id!==intent.subscriptionId||r.customer!==intent.customerId||r.externalReference!=="vitrina-"+intent.shopId||
 r.status!=="ACTIVE"||r.cycle!=="MONTHLY"||r.billingType!=="PIX"||!/^\d{4}-\d{2}-\d{2}$/.test(r.nextDueDate))throw Error("BILLING_RECURRENCE_IDENTITY");
 return centsFromAsaas(r.value);
}
async function invoices(request:Requester,intent:RecurrenceIntent){
 const p=await request<{data:Invoice[];hasMore:boolean}>("/subscriptions/"+encodeURIComponent(intent.subscriptionId)+"/payments?limit=100");
 assertCompleteInvoicePage(p.data,p.hasMore,intent.subscriptionId,intent.customerId);
 return p.data;
}
function assess(items:Invoice[],intent:RecurrenceIntent){
 for(const i of items){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(i.dueDate))throw Error("BILLING_INVOICE_DATE");
  if(i.status==="DELETED")continue;
  // Never change a previously generated invoice here, including a paid future invoice.
  if(i.dueDate>=intent.dueOn){
   if(centsFromAsaas(i.value)!==intent.nextCents)throw Error("BILLING_FUTURE_INVOICE_DIVERGENCE");
   if(!["PENDING","RECEIVED","CONFIRMED"].includes(i.status))throw Error("BILLING_FUTURE_INVOICE_REVIEW");
  }else if(!["RECEIVED","CONFIRMED","RECEIVED_IN_CASH","REFUNDED"].includes(i.status))throw Error("BILLING_CURRENT_INVOICE_OPEN");
 }
}
/** Caller owns a persisted, serialized reservation. No entitlement is granted here.
 * Lost response: read remote state first; never bulk-update pending invoices.
 * Generated divergent invoices require explicit reconciliation, not a blind PUT.
 */
export async function synchronizeRecurrence(request:Requester,intent:RecurrenceIntent){
 if(!/^sub_[a-zA-Z0-9_]+$/.test(intent.subscriptionId)||
 !Number.isSafeInteger(intent.previousCents)||!Number.isSafeInteger(intent.nextCents)||intent.previousCents<=0||intent.nextCents<500||
 !/^\d{4}-\d{2}-\d{2}$/.test(intent.dueOn))throw Error("BILLING_RECURRENCE_INTENT");
 const path="/subscriptions/"+encodeURIComponent(intent.subscriptionId);
 const before=await request<Remote>(path),amount=verify(before,intent);
 assess(await invoices(request,intent),intent);
 if(amount!==intent.nextCents){
  if(amount!==intent.previousCents||before.nextDueDate!==intent.dueOn)throw Error("BILLING_RECURRENCE_DIVERGENCE");
  await request<Remote>(path,{method:"PUT",body:JSON.stringify({value:intent.nextCents/100,updatePendingPayments:false})});
 }
 const verified=await request<Remote>(path);
 if(verify(verified,intent)!==intent.nextCents)throw Error("BILLING_RECURRENCE_UNCONFIRMED");
 assess(await invoices(request,intent),intent);
 if(verified.nextDueDate!==intent.dueOn)throw Error("BILLING_CYCLE_CHANGED");
 return {verifiedCents:intent.nextCents,effectiveOn:intent.dueOn};
}
