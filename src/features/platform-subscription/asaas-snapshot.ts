export type BillingOutcome = "pending" | "late" | "paid" | "reversed" | "canceled";

export function mapAsaasStatus(status: string): BillingOutcome | undefined {
  switch (status) {
    case "PENDING": case "AWAITING_RISK_ANALYSIS": return "pending";
    case "OVERDUE": return "late";
    case "CONFIRMED": case "RECEIVED": case "RECEIVED_IN_CASH": return "paid";
    case "REFUNDED": case "CHARGEBACK_REQUESTED": case "CHARGEBACK_DISPUTE":
    case "AWAITING_CHARGEBACK_REVERSAL": return "reversed";
    case "DELETED": return "canceled";
    default: return undefined;
  }
}

export function centsFromAsaas(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw Error("INVALID_AMOUNT");
  const cents = Math.round(value * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 2147483647 ||
      Math.abs(value * 100 - cents) > 0.000001) throw Error("INVALID_AMOUNT");
  return cents;
}

export type BillingChargeIdentity = {
  id: string; subscription?: string; customer?: string; billingType?: string;
  currency?: string; value: number; dueDate: string; status: string; deleted?: boolean;
};
export function subscriptionSnapshot(charge: BillingChargeIdentity, linked: {
  customer_ref: string | null; provider_environment: string;
}, environment: string): { amount: number; outcome: BillingOutcome } {
  if (!/^pay_[a-zA-Z0-9_]{1,145}$/.test(charge.id) ||
      !/^sub_[a-zA-Z0-9_]+$/.test(charge.subscription ?? "") ||
      !linked.customer_ref || !/^cus_[a-zA-Z0-9_]+$/.test(linked.customer_ref) ||
      charge.customer !== linked.customer_ref || linked.provider_environment !== environment ||
      (charge.currency !== undefined && charge.currency !== "BRL") ||
      (charge.billingType !== "PIX" &&
       !(charge.status === "RECEIVED_IN_CASH" && charge.billingType === "RECEIVED_IN_CASH")))
    throw Error("BILLING_IDENTITY_MISMATCH");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(charge.dueDate) ||
      !Number.isFinite(Date.parse(charge.dueDate)) ||
      new Date(charge.dueDate).toISOString().slice(0,10) !== charge.dueDate)
    throw Error("INVALID_DUE_DATE");
  if (charge.deleted === true && !["PENDING","OVERDUE","DELETED"].includes(charge.status))
    throw Error("BILLING_STATUS_REVIEW");
  const outcome = mapAsaasStatus(charge.deleted === true ? "DELETED" : charge.status);
  if (!outcome) throw Error("BILLING_STATUS_REVIEW");
  return { amount: centsFromAsaas(charge.value), outcome };
}
