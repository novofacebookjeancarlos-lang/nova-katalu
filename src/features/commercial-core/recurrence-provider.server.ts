import {centsFromAsaas} from "../platform-subscription/asaas-snapshot.ts";
import {assertCompleteInvoicePage} from "../platform-subscription/asaas-verified-payment.ts";
type Requester=<T>(path:string,init?:RequestInit)=>Promise<T>;
type Remote={id:string;customer:string;externalReference:string;status:string;cycle:string;billingType:string;value:number;nextDueDate:string};
type Invoice={id:string;subscription:string;customer:string;dueDate:string;status:string;value:number;deleted?:boolean};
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
  out.push(...p.data.map(i=>i.deleted===true&&["PENDING","OVERDUE","DELETED"].includes(i.status)?{...i,status:"DELETED"}:i));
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

export type PlanCancellationIntent={action:"cancel";subscriptionId:string;customerId:string;shopId:string;dueOn:string;operationId:string;verified:boolean};
type CancelRemote={id:string;customer:string;externalReference:string;cycle:string;billingType:string;deleted?:boolean};
function verifyCancellationIdentity(item:CancelRemote,intent:PlanCancellationIntent){
 if(item.id!==intent.subscriptionId||item.customer!==intent.customerId||item.externalReference!=="vitrina-"+intent.shopId||
 item.cycle!=="MONTHLY"||item.billingType!=="PIX")throw Error("BILLING_CANCEL_IDENTITY");
}
async function readCancellation(request:Requester,intent:PlanCancellationIntent){
 const q=new URLSearchParams({customer:intent.customerId,externalReference:"vitrina-"+intent.shopId,includeDeleted:"true",limit:"100"});
 const page=await request<{data:CancelRemote[];hasMore:boolean}>("/subscriptions?"+q);
 if(page.hasMore!==false||!Array.isArray(page.data)||page.data.length!==1)throw Error("BILLING_CANCEL_REVIEW");
 const item=page.data[0];verifyCancellationIdentity(item,intent);return item;
}
/** DELETE ends recurring collection, not locally purchased coverage. Re-read
 * exact deleted identity after a lost response. No DELETE for an unknown ID. */
export async function synchronizePlanCancellation(request:Requester,intent:PlanCancellationIntent,observe:(paymentId:string)=>Promise<void>){
 if(!/^sub_[a-zA-Z0-9_]+$/.test(intent.subscriptionId)||!/^cus_[a-zA-Z0-9_]+$/.test(intent.customerId)||
 !/^\d{4}-\d{2}-\d{2}$/.test(intent.dueOn))throw Error("BILLING_CANCEL_INTENT");
 const remote=await readCancellation(request,intent);
 const scope={...intent,previousCents:500,nextCents:500};
 const before=await invoices(request,scope);
 for(const i of before){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(i.dueDate))throw Error("BILLING_INVOICE_DATE");
  // Never silently erase an earlier unpaid invoice. Escalate the divergence.
  if(i.dueDate<intent.dueOn&&["PENDING","OVERDUE","AWAITING_RISK_ANALYSIS"].includes(i.status))throw Error("BILLING_CANCEL_PRIOR_INVOICE_OPEN");
  if(i.dueDate>=intent.dueOn)await observe(i.id);
 }
 if(remote.deleted!==true){
  const result=await request<{id:string;deleted:boolean}>("/subscriptions/"+encodeURIComponent(intent.subscriptionId),{method:"DELETE"});
  if(result.id!==intent.subscriptionId||result.deleted!==true)throw Error("BILLING_CANCEL_UNCONFIRMED");
 }
 if((await readCancellation(request,intent)).deleted!==true)throw Error("BILLING_CANCEL_UNCONFIRMED");
 const after=await invoices(request,scope);
 for(const i of after){
  if(i.dueDate>=intent.dueOn){
   await observe(i.id);
   if(["PENDING","OVERDUE","AWAITING_RISK_ANALYSIS"].includes(i.status))throw Error("BILLING_CANCEL_FUTURE_INVOICE_OPEN");
  }
 }
 return {effectiveOn:intent.dueOn,operationId:intent.operationId,providerId:intent.subscriptionId};
}
