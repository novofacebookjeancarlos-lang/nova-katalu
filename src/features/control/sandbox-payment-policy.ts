import {normalizePayment} from "../platform-subscription/asaas-verified-payment.ts";
export type SandboxIdentity={storeId:string;amountCents:number;customerId:string;subscriptionId:string|null;reference:string|null;status:string;environment:string;dueOn:string};
export function sandboxPaymentEnabled(env:Record<string,string|undefined>,publicUrl:string|undefined):boolean{
 const ref=env.CONTROL_SANDBOX_PROJECT_REF;
 if(env.CONTROL_ASAAS_SANDBOX_ENABLED!=="true"||env.ASAAS_MODE!=="sandbox"||
    !env.ASAAS_SANDBOX_KEY||env.ASAAS_PRODUCTION_KEY||!ref||!/^([a-z0-9]{20})$/.test(ref)||
    ref==="kzimrbknxnmczssirguu")return false;
 const isolated="https://"+ref+".supabase.co";
 return env.SUPABASE_URL===isolated&&publicUrl===isolated;
}
export function verifySandboxPayment(raw:unknown,id:string,local:SandboxIdentity,expected:number){
 const snapshot=normalizePayment(raw,id,new Date().toISOString());
 if(local.environment!=="sandbox"||!Number.isSafeInteger(expected)||expected!==local.amountCents||
    snapshot.originalAmountCents!==expected||snapshot.amountCents!==expected||
    snapshot.customer!==local.customerId||snapshot.subscription!==local.subscriptionId||
    (local.reference!==null&&snapshot.externalReference!==local.reference)||snapshot.dueDate!==local.dueOn)
  throw Error("SANDBOX_PAYMENT_IDENTITY");
 if(!["PENDING","OVERDUE","RECEIVED","CONFIRMED"].includes(snapshot.status)||snapshot.refundItems.length>0||
    (snapshot.refundDoneCents??0)>0)throw Error("SANDBOX_PAYMENT_STATE");
 return snapshot;
}
export function sandboxConfirmPath(id:string){
 if(!/^pay_[a-zA-Z0-9_]{1,145}$/.test(id))throw Error("SANDBOX_PAYMENT_ID");
 return "/sandbox/payment/"+encodeURIComponent(id)+"/confirm";
}
