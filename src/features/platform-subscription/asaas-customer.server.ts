import { billingControls } from "./billing-durable-policy.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { asaas } from "../../lib/asaas.server.ts";
import { normalizeDocument, validBillingIdentity, type BillingIdentity } from "./billing-document.ts";

type Customer = {
  id: string;
  externalReference?: string | null;
  cpfCnpj?: string | null;
};
type CustomerList = { data: Customer[]; hasMore?: boolean };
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
    .eq("store_id", storeId).eq("kind","plan").is("customer_ref", null)
    .select("store_id").maybeSingle();
  if (error) throw new Error("Não foi possível vincular o pagador.");
  if (!data) {
    const current=await db.from("subscriptions").select("customer_ref").eq("store_id",storeId).eq("kind","plan").single();
    if(current.error||current.data?.customer_ref!==customerId)throw Error("Não foi possível vincular o pagador.");
  }
}

/** Recovery never reserves a new POST. An incomplete page is not proof of absence. */
export async function recoverAsaasCustomer(db:SupabaseClient,storeId:string):Promise<string|null> {
  const { data: subscription, error } = await db.from("subscriptions")
    .select("customer_ref").eq("store_id", storeId).eq("kind","plan").single();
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
  if(!Array.isArray(existing.data)||existing.hasMore!==false)throw Error("Busca de pagador inconclusiva.");
  const matching = existing.data.filter(item => item.externalReference === storeId);
  if (matching.length > 1 || matching.length!==existing.data.length) {
    throw new Error("Pagadores duplicados ou paginação inconclusiva: conciliação necessária.");
  }
  if (matching.length === 1) {
    const customerId = verified(matching[0], storeId);
    await saveCustomer(db, storeId, customerId);
    return customerId;
  }
  return null;
}

async function reserveCustomer(db:SupabaseClient,storeId:string){
  const { data: claim, error: claimError } = await db.from("subscriptions")
    .update({ customer_creating_since: new Date().toISOString() })
    .eq("store_id", storeId).eq("kind","plan").is("customer_ref", null)
    .is("customer_creating_since", null)
    .select("store_id").maybeSingle();
  if (claimError) throw claimError;
  return !!claim;
}

export async function getOrCreateAsaasCustomer(db:SupabaseClient,storeId:string,identity:BillingIdentity,reserve?:()=>Promise<boolean>):Promise<string>{
  if (!validBillingIdentity(identity)) throw new Error("Dados de faturamento inválidos.");
  const recovered=await recoverAsaasCustomer(db,storeId);
  if(recovered)return recovered;
  if(!reserve&&!billingControls().newContracts)throw Error("Novas contratações temporariamente indisponíveis.");
  const claim = reserve ? await reserve() : await reserveCustomer(db,storeId);
  if (!claim) throw new Error("Cadastro em conciliação. Verifique a referência antes de repetir.");

  // NÃO liberar a reserva se a resposta for incerta: o Asaas pode ter criado.
  let created: Customer;
  try {
    created = await asaas<Customer>("/customers", {
      method: "POST",
      body: JSON.stringify({
        name: identity.name.trim(),
        cpfCnpj: normalizeDocument(identity.cpfCnpj),
        email: identity.email.trim(),
        externalReference: storeId,
      }),
    });
  } catch (cause) {
    // Uma rejeição explícita de validação (4xx) não cria o pagador.
    // Timeout, 5xx ou resposta ambígua mantêm a reserva para conciliação.
    if (cause instanceof Error && /^Asaas respondeu HTTP (400|422)\.$/.test(cause.message)) {
      const { error: releaseError } = await db.from("subscriptions")
        .update({ customer_creating_since: null })
        .eq("store_id", storeId).eq("kind","plan").is("customer_ref", null);
      if (releaseError) throw releaseError;
      throw new Error("Dados de faturamento recusados pelo Asaas.");
    }
    throw cause;
  }
  const customerId = verified(created, storeId);
  await saveCustomer(db, storeId, customerId);
  return customerId;
}
