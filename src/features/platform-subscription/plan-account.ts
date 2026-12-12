import { saoPauloDate } from "./access-status.ts";

export type PlanId = "catalog" | "storefront";
export function parsePlanId(value: unknown): PlanId | undefined {
  return value === "catalog" || value === "storefront" ? value : undefined;
}

export type PlanOption = {
  id: PlanId; title: string; detail: string; monthlyCents: number | null;
  available: boolean; features: string[];
};
export type SubscriptionSummary = {
  status: "pending" | "active" | "late" | "suspended" | "canceled";
  paidUntil: string | null; monthlyCents: number; hasProvider: boolean;
  environmentMismatch?: boolean;
};
export type ChargeSummary = {
  dueOn: string; status: "pending" | "late" | "paid" | "reversed" | "canceled"; amountCents: number;
};
export type BillingOverview = {
  store: { id: string; slug: string; mode: PlanId; onboardingStep: number } | null;
  subscription: SubscriptionSummary | null;
  pendingCharge: ChargeSummary | null;
  charges: ChargeSummary[];
  plans: PlanOption[];
  sandbox: boolean;
  personalized?:{accessState?:string;scheduled?:{mode:PlanId;products:number;photos:number;monthlyCents:number;effectiveOn:string;status:string}|null;terms:{mode:PlanId;products:number;photos:number;monthlyCents:number}|null;trial:{endsAt:string;firstDueOn:string;active:boolean;revoked:boolean;billingReady?:boolean}|null;trialAvailable:boolean;canSelect:boolean;usage:{products:number;photos:number}|null};
};
export function formatBillingMoney(cents: number | null): string {
  if (cents == null) return "Em definição";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}
export function formatBillingDate(date: string | null): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "—";
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}
export function subscriptionLabel(sub: SubscriptionSummary | null, now: Date = new Date()) {
  if (!sub) return "Não contratado";
  if (sub.environmentMismatch) return "Revisão necessária";
  if (sub.status === "canceled") return "Cancelado";
  if (sub.status === "suspended") return "Suspenso";
  if (sub.status === "late") return "Em atraso";
  if (sub.status === "pending") return "Aguardando pagamento";
  return sub.paidUntil && sub.paidUntil >= saoPauloDate(now) ? "Ativo" : "Vencido";
}
export function canChoosePlan(overview: BillingOverview): boolean {
  const shop = overview.store, sub = overview.subscription;
  return !!shop && !sub?.environmentMismatch && shop.onboardingStep <= 6 &&
    (!sub || (sub.status === "pending" && !sub.hasProvider && !sub.paidUntil));
}
export type RemoteInvoice = { id?: string; status: string; dueDate: string; invoiceUrl?: string; subscription?: string };
/** Use an existing pending/overdue Asaas invoice. Never create a second charge to 'renew'. */
export function findRenewalInvoice(payments: RemoteInvoice[]) {
  return payments.filter(payment =>
    (payment.status === "PENDING" || payment.status === "OVERDUE") &&
    typeof payment.dueDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(payment.dueDate)
  ).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] ?? null;
}
export function safeAsaasInvoiceUrl(candidate: unknown, environment: "sandbox" | "production" = "sandbox"): string | null {
  if (typeof candidate !== "string" || candidate.length > 2048) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (url.port || url.hostname !== (environment === "production" ? "www.asaas.com" : "sandbox.asaas.com")) return null;
    return url.toString();
  } catch { return null; }
}
