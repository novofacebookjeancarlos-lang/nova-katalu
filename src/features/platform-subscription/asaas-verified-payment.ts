import { centsFromAsaas } from "./asaas-snapshot.ts";

export type RefundItem = { status: "PENDING" | "DONE" | "CANCELLED"; cents: number };
export type VerifiedPayment = {
  paymentId: string; customer: string; subscription: string | null;
  externalReference: string | null; currency: "BRL"; method: "PIX";
  amountCents: number; originalAmountCents: number; dueDate: string;
  observedAt: string; paidOn?: string; status: string; refundDoneCents: number | null; refundItems: RefundItem[];
};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function requiredAccount(value: unknown): string {
  if(typeof value!=="string"||!uuid.test(value))throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
  return value.toLowerCase();
}
function normalizeRefunds(rawRefunds: unknown, amountCents: number) {
  const refundItems:RefundItem[]=[];
  if(rawRefunds!=null){
    if(!Array.isArray(rawRefunds)||rawRefunds.length>100)throw Error("BILLING_STATUS_REVIEW");
    for(const raw of rawRefunds){
      if(!raw||!["DONE","PENDING","CANCELLED"].includes(raw.status))throw Error("BILLING_STATUS_REVIEW");
      refundItems.push({status:raw.status,cents:centsFromAsaas(raw.value)});
    }
  }
  const done=refundItems.reduce((sum,r)=>sum+(r.status==="DONE"?r.cents:0),0);
  if(done>amountCents)throw Error("BILLING_STATUS_REVIEW");
  return {refundItems,refundDoneCents:rawRefunds==null?null:done};
}

export function normalizePayment(raw: unknown, paymentId: string, observedAt: string): VerifiedPayment {
  if (!raw || typeof raw!=="object") throw Error("BILLING_IDENTITY_MISMATCH");
  const c=raw as Record<string,unknown>;
  if(c.id!==paymentId||!/^pay_[a-zA-Z0-9_]{1,145}$/.test(paymentId)||
     typeof c.customer!=="string"||!/^cus_[a-zA-Z0-9_]+$/.test(c.customer)||
     (c.subscription!=null&&(typeof c.subscription!=="string"||!/^sub_[a-zA-Z0-9_]+$/.test(c.subscription)))||
     (c.currency!=null&&c.currency!=="BRL")||c.billingType!=="PIX")throw Error("BILLING_IDENTITY_MISMATCH");
  const amountCents=centsFromAsaas(c.value);
  const originalAmountCents=c.originalValue==null?amountCents:centsFromAsaas(c.originalValue);
  if(typeof c.dueDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(c.dueDate)||
     !Number.isFinite(Date.parse(c.dueDate))||new Date(c.dueDate).toISOString().slice(0,10)!==c.dueDate)throw Error("INVALID_DUE_DATE");
  if(typeof c.status!=="string"||!(/^[A-Z_0-9]{1,64}$/).test(c.status))throw Error("BILLING_STATUS_REVIEW");
  const status=c.deleted===true&&["PENDING","OVERDUE","DELETED"].includes(c.status)?"DELETED":c.status;
  if(c.deleted===true&&status!=="DELETED")throw Error("BILLING_STATUS_REVIEW");
  const {refundItems,refundDoneCents}=normalizeRefunds(c.refunds,amountCents);
  return {paymentId,customer:c.customer,subscription:typeof c.subscription==="string"?c.subscription:null,
    externalReference:typeof c.externalReference==="string"&&/^katalu-(?:ai|commercial)-[0-9a-f-]{36}$/i.test(c.externalReference)?c.externalReference:null,
    ...(typeof c.paymentDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(c.paymentDate)&&Number.isFinite(Date.parse(c.paymentDate))&&new Date(c.paymentDate).toISOString().slice(0,10)===c.paymentDate?{paidOn:c.paymentDate}:{}),
    currency:"BRL",method:"PIX",amountCents,originalAmountCents,dueDate:c.dueDate,observedAt,status,
    refundDoneCents,refundItems};
}

/** Quote recovery must not mistake a partial or ambiguous invoice list for complete evidence. */
export function assertCompleteInvoicePage(payments: unknown, hasMore: unknown, provider: string, customer: string | null) {
  if (!/^sub_[a-zA-Z0-9_]+$/.test(provider) || !customer || !/^cus_[a-zA-Z0-9_]+$/.test(customer) ||
      hasMore !== false || !Array.isArray(payments) || payments.length > 100)
    throw Error("BILLING_QUOTE_PAYMENT_SCOPE");
  const seen = new Set<string>();
  for (const payment of payments) {
    if (!payment || typeof payment !== "object" || typeof payment.id !== "string" ||
        !/^pay_[a-zA-Z0-9_]{1,145}$/.test(payment.id) || payment.subscription !== provider ||
        payment.customer !== customer || seen.has(payment.id)) throw Error("BILLING_QUOTE_PAYMENT_SCOPE");
    seen.add(payment.id);
  }
}
