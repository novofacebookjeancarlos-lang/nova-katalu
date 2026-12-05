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
 const out:Invoice[]=[];
 for(let offset=0;offset<1000;offset+=100){
  const p=await request<{data:Invoice[];hasMore:boolean}>("/subscriptions/"+encodeURIComponent(intent.subscriptionId)+"/payments?limit=100&offset="+offset);
  if(!Array.isArray(p.data)||typeof p.hasMore!=="boolean"||(p.hasMore&&p.data.length!==100))throw Error("BILLING_INVOICE_PAGE");
  assertCompleteInvoicePage(p.data,false,intent.subscriptionId,intent.customerId);
  out.push(...p.data);
  if(!p.hasMore){if(new Set(out.map(i=>i.id)).size!==out.length)throw Error("BILLING_INVOICE_DUPLICATE");return out;}
 }
 throw Error("BILLING_INVOICE_PAGE");
}
function assess(items:Invoice[],intent:RecurrenceIntent){
 const future:Invoice[]=[];
 for(const i of items){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(i.dueDate))throw Error("BILLING_INVOICE_DATE");
  if(i.status==="DELETED")continue;
  if(i.dueDate>=intent.dueOn){
   if(!["PENDING","RECEIVED","CONFIRMED"].includes(i.status))throw Error("BILLING_FUTURE_INVOICE_REVIEW");
   if(i.dueDate===intent.dueOn)future.push(i);
   if(centsFromAsaas(i.value)!==intent.nextCents&&(i.dueDate!==intent.dueOn||i.status!=="PENDING"||centsFromAsaas(i.value)!==intent.previousCents))throw Error("BILLING_FUTURE_INVOICE_DIVERGENCE");
  }else if(!["RECEIVED","CONFIRMED","RECEIVED_IN_CASH","REFUNDED"].includes(i.status))throw Error("BILLING_CURRENT_INVOICE_OPEN");
 }
 if(future.length>1)throw Error("BILLING_FUTURE_INVOICE_DUPLICATE");
 return future[0];
}
function verifyInvoice(remote:Invoice,expected:Invoice,intent:RecurrenceIntent){
 if(remote.id!==expected.id||remote.subscription!==intent.subscriptionId||remote.customer!==intent.customerId||remote.dueDate!==intent.dueOn)throw Error("BILLING_INVOICE_IDENTITY");
}
async function updateNextInvoice(request:Requester,intent:RecurrenceIntent,invoice:Invoice|undefined){
 if(!invoice||centsFromAsaas(invoice.value)===intent.nextCents)return;
 const path="/payments/"+encodeURIComponent(invoice.id);
 const current=await request<Invoice>(path);verifyInvoice(current,invoice,intent);
 if(centsFromAsaas(current.value)===intent.nextCents)return;
 if(current.status!=="PENDING"||centsFromAsaas(current.value)!==intent.previousCents)throw Error("BILLING_FUTURE_INVOICE_DIVERGENCE");
 await request<Invoice>(path,{method:"PUT",body:JSON.stringify({value:intent.nextCents/100})});
 const after=await request<Invoice>(path);verifyInvoice(after,invoice,intent);
 if(centsFromAsaas(after.value)!==intent.nextCents)throw Error("BILLING_FUTURE_INVOICE_UNCONFIRMED");
}
/** Caller owns a persisted, serialized reservation. No entitlement is granted here.
 * Lost response: read remote state first; never bulk-update pending invoices.
 * Only one verified pending invoice at the exact next anchor may be updated; never a paid invoice.
 */
export async function synchronizeRecurrence(request:Requester,intent:RecurrenceIntent){
 if(!/^sub_[a-zA-Z0-9_]+$/.test(intent.subscriptionId)||
 !Number.isSafeInteger(intent.previousCents)||!Number.isSafeInteger(intent.nextCents)||intent.previousCents<=0||intent.nextCents<500||
 !/^\d{4}-\d{2}-\d{2}$/.test(intent.dueOn))throw Error("BILLING_RECURRENCE_INTENT");
 const path="/subscriptions/"+encodeURIComponent(intent.subscriptionId);
 const before=await request<Remote>(path),amount=verify(before,intent);
 const existing=assess(await invoices(request,intent),intent);
 if(amount!==intent.nextCents){
  if(amount!==intent.previousCents||(before.nextDueDate!==intent.dueOn&&!existing))throw Error("BILLING_RECURRENCE_DIVERGENCE");
  await request<Remote>(path,{method:"PUT",body:JSON.stringify({value:intent.nextCents/100,updatePendingPayments:false})});
 }
 const verified=await request<Remote>(path);
 if(verify(verified,intent)!==intent.nextCents)throw Error("BILLING_RECURRENCE_UNCONFIRMED");
 const next=assess(await invoices(request,intent),intent);
 await updateNextInvoice(request,intent,next);
 const final=assess(await invoices(request,intent),intent);
 if(final&&centsFromAsaas(final.value)!==intent.nextCents)throw Error("BILLING_FUTURE_INVOICE_UNCONFIRMED");
 if(verified.nextDueDate!==intent.dueOn&&!final)throw Error("BILLING_CYCLE_CHANGED");
 return {verifiedCents:intent.nextCents,effectiveOn:intent.dueOn};
}
