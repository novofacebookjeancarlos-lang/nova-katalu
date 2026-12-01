import type { SupabaseClient } from "@supabase/supabase-js";
import { asaas } from "../../lib/asaas.server";

type Customer = {
  id: string;
  externalReference?: string | null;
  cpfCnpj?: string | null;
};
type CustomerList = { data: Customer[]; hasMore?: boolean };
type BillingIdentity = { name: string; cpfCnpj: string; email: string };

export function normalizeDocument(document: string) {
  return document.replace(/\D/g, "");
}

export function validBillingIdentity(identity: BillingIdentity) {
  const digits = normalizeDocument(identity.cpfCnpj);
  return identity.name.trim().length >= 3 &&
    identity.name.trim().length <= 120 &&
    [11, 14].includes(digits.length) &&
    /^\S+@\S+\.\S+$/.test(identity.email);
}

function verified(customer: Customer, storeId: string) {
  if (!/^cus_[a-zA-Z0-9_]+$/.test(customer.id) ||
      customer.externalReference !== storeId) {
    throw new Error("Pagador do provedor sem referência verificada.");
  }
  return customer.id;
}

async function saveCustomer(db: SupabaseClient, storeId: string, customerId: string) {
  const { data, error } = await db.from("subscriptions")
    .update({ customer_ref: customerId, customer_creating_since: null })
    .eq("store_id", storeId).is("customer_ref", null)
    .select("store_id").maybeSingle();
  if (error || !data) throw new Error("Não foi possível vincular o pagador.");
}

export async function getOrCreateAsaasCustomer(
  db: SupabaseClient, storeId: string, identity: BillingIdentity,
): Promise<string> {
  if (!validBillingIdentity(identity)) throw new Error("Dados de faturamento inválidos.");
  const { data: subscription, error } = await db.from("subscriptions")
    .select("customer_ref").eq("store_id", storeId).single();
  if (error) throw error;

  if (subscription.customer_ref) {
    const customer = await asaas<Customer>(
      `/customers/${encodeURIComponent(subscription.customer_ref)}`,
    );
    return verified(customer, storeId);
  }

  // Recuperação antes de qualquer POST: necessária após timeout incerto.
  const existing = await asaas<CustomerList>(
    `/customers?externalReference=${encodeURIComponent(storeId)}&limit=100`,
  );
  const matching = existing.data.filter(item => item.externalReference === storeId);
  if (matching.length > 1 || existing.hasMore) {
    throw new Error("Pagadores duplicados ou paginação inconclusiva: conciliação necessária.");
  }
  if (matching.length === 1) {
    const customerId = verified(matching[0], storeId);
    await saveCustomer(db, storeId, customerId);
    return customerId;
  }

  const { data: claim, error: claimError } = await db.from("subscriptions")
    .update({ customer_creating_since: new Date().toISOString() })
    .eq("store_id", storeId).is("customer_ref", null)
    .is("customer_creating_since", null)
    .select("store_id").maybeSingle();
  if (claimError) throw claimError;
  if (!claim) throw new Error("Cadastro em conciliação. Verifique a referência antes de repetir.");

  // NÃO liberar a reserva se a resposta for incerta: o Asaas pode ter criado.
  const created = await asaas<Customer>("/customers", {
    method: "POST",
    body: JSON.stringify({
      name: identity.name.trim(),
      cpfCnpj: normalizeDocument(identity.cpfCnpj),
      email: identity.email.trim(),
      externalReference: storeId,
    }),
  });
  const customerId = verified(created, storeId);
  await saveCustomer(db, storeId, customerId);
  return customerId;
}
