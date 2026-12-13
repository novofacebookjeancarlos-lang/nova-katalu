import type { SupabaseClient } from "@supabase/supabase-js";
import { asaas, AsaasHttpError, type AsaasEnvironment, type Charge } from "../../lib/asaas.server.ts";
import { issueStandalonePix, readPixPayment } from "../commercial-core/standalone-pix.server.ts";
import { validBillingIdentity, normalizeDocument, type BillingIdentity } from "../platform-subscription/billing-document.ts";
import { centsFromAsaas } from "../platform-subscription/asaas-snapshot.ts";

export type ResaleOrder = {
  id: string;
  store_id: string;
  owner_id: string;
  mode: "catalog" | "storefront";
  amount_cents: number;
  due_on: string;
  environment: AsaasEnvironment;
  account_id: string;
  customer_id: string | null;
  payment_id: string | null;
  state: "pending" | "paid" | "reversed";
};

const orders = "resale_lifetime_orders";
const referencePrefix = "katalu-lifetime-";
type Customer = { id: string; externalReference: string };

async function claim(db: SupabaseClient, order: ResaleOrder, field: "customer_claimed" | "payment_claimed") {
  const result = await db.from(orders).update({[field]: true}).eq("id",order.id)
    .eq("state","pending").eq(field,false).select("id").maybeSingle();
  if (result.error) throw result.error;
  return !!result.data;
}

async function releaseValidationFailure(db: SupabaseClient, order: ResaleOrder, field: "customer_claimed" | "payment_claimed", error: unknown): Promise<never> {
  if (error instanceof AsaasHttpError && [400,422].includes(error.status)) {
    const result = await db.from(orders).update({[field]: false}).eq("id",order.id)
      .eq("state","pending").is(field === "payment_claimed" ? "payment_id" : "customer_id",null);
    if (result.error) throw result.error;
  }
  throw error;
}

async function bindCustomer(db: SupabaseClient, order: ResaleOrder, customerId: string) {
  const saved = await db.from(orders).update({customer_id:customerId}).eq("id",order.id)
    .is("customer_id",null).select("customer_id").maybeSingle();
  if (saved.error) throw saved.error;
  if (!saved.data) {
    const current = await db.from(orders).select("customer_id").eq("id",order.id).single();
    if (current.error || current.data.customer_id !== customerId) throw Error("BILLING_IDENTITY_MISMATCH");
  }
}

async function customerFor(db: SupabaseClient, order: ResaleOrder, identity?: BillingIdentity) {
  if (order.customer_id) return order.customer_id;
  const reference = referencePrefix + order.id;
  const found = await asaas<{data: Customer[]; hasMore: boolean}>("/customers?" +
    new URLSearchParams({externalReference:reference,limit:"100"}));
  if (!Array.isArray(found.data) || found.hasMore !== false || found.data.length > 1) throw Error("RESALE_CUSTOMER_AMBIGUOUS");
  let customer = found.data[0];
  if (!customer && identity && validBillingIdentity(identity)) {
    if (!await claim(db,order,"customer_claimed")) return null;
    try {
      customer = await asaas<Customer>("/customers",{
        method:"POST",body:JSON.stringify({
          name:identity.name.trim(),email:identity.email,cpfCnpj:normalizeDocument(identity.cpfCnpj),
          externalReference:reference,notificationDisabled:true,
        }),
      });
    } catch (error) { return releaseValidationFailure(db,order,"customer_claimed",error); }
  }
  if (!customer) return null;
  if (!/^cus_[a-zA-Z0-9_]+$/.test(customer.id) || customer.externalReference !== reference) throw Error("BILLING_IDENTITY_MISMATCH");
  await bindCustomer(db,order,customer.id);
  return customer.id;
}

function verifyResaleCharge(order: string, payment: Charge, expectedId: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(order) ||
      payment.id !== expectedId || payment.subscription != null || payment.billingType !== "PIX" ||
      (payment.currency != null && payment.currency !== "BRL")) throw Error("BILLING_IDENTITY_MISMATCH");
}

export async function applyResalePayment(
  db: SupabaseClient, environment: AsaasEnvironment, account: string, payment: Charge, expectedId: string,
  job?: {id:string;leaseId:string},
) {
  const reference = payment?.externalReference;
  if (typeof reference !== "string" || !reference.startsWith(referencePrefix)) return null;
  const order = reference.slice(referencePrefix.length);
  verifyResaleCharge(order,payment,expectedId);
  const outcome = payment.deleted || ["DELETED","REFUNDED"].includes(payment.status)
    ? "reversed" : ["RECEIVED","CONFIRMED"].includes(payment.status) ? "paid" : "pending";
  const result = await db.rpc(job ? "resale_settle_fenced_lifetime" : "resale_settle_lifetime",{
    p_order:order,p_payment:payment.id,p_environment:environment,p_account:account,
    p_customer:payment.customer,p_amount:centsFromAsaas(payment.value),p_due:payment.dueDate,p_outcome:outcome,
    ...(job?{p_job:job.id,p_lease:job.leaseId}:{}),
  });
  if (result.error || !["pending","paid","reversed"].includes(result.data)) throw Error("RESALE_PAYMENT_UNCERTAIN");
  return result.data as ResaleOrder["state"];
}

export async function resalePayment(db: SupabaseClient, order: ResaleOrder, identity?: BillingIdentity) {
  if (order.state !== "pending") return { state:order.state,pix:null };
  const customer = await customerFor(db,order,identity);
  if (!customer) return {state:order.state,pix:null};
  const request = async <T>(path:string,init?:RequestInit) => {
    try { return await asaas<T>(path,init); }
    catch (error) {
      if (init?.method === "POST") return releaseValidationFailure(db,order,"payment_claimed",error);
      throw error;
    }
  };
  const payment = await issueStandalonePix(request,"lifetime",{
    customer,reference:referencePrefix+order.id,amountCents:order.amount_cents,dueOn:order.due_on,
  },()=>claim(db,order,"payment_claimed"),!!identity,order.payment_id);
  if (!payment) return {state:order.state,pix:null};
  const state = await applyResalePayment(db,order.environment,order.account_id,payment,payment.id);
  return {state,pix:state === "pending" ? await readPixPayment(asaas,payment) : null};
}

/** The durable inbox is admitted before this fast path. A provider failure stays
 * recoverable by the normal worker even if the checkout is already closed. */
export async function expediteResaleSettlement(db: SupabaseClient, environment: AsaasEnvironment, account: string, id: string) {
  const linked = await db.from(orders).select("id").eq("environment",environment).eq("account_id",account)
    .eq("payment_id",id).maybeSingle();
  if (linked.error) throw linked.error;
  if (linked.data) await applyResalePayment(db,environment,account,await asaas<Charge>("/payments/"+encodeURIComponent(id)),id);
}
