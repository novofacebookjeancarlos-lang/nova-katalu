import type { UpgradeKind } from "./upgrade-policy.ts";

export type UpgradeContract = {
  id: string; store_id: string; kind: UpgradeKind; monthly_cents: number;
  customer_ref: string; provider_id: string | null; creating_since: string | null;
  provider_environment: "sandbox" | "production"; first_due_on: string;
  status: string; cancel_at_period_end: boolean;
};
export type ProviderContract = Omit<UpgradeContract,"kind"> & { kind: UpgradeKind | "plan" | "video" };
type Remote = {
  id: string; customer: string; externalReference: string; value: number;
  cycle: string; billingType: string; deleted?: boolean; status?: string;
};
type Provider = <T>(path: string, init?: RequestInit) => Promise<T>;
type Dependencies = {
  request: Provider;
  claim: () => Promise<boolean>;
  bind: (providerId: string) => Promise<void>;
};
export function upgradeReference(id: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    throw new Error("Contrato inválido.");
  return `katalu-upgrade-${id}`;
}
function contractReference(contract: ProviderContract) {
  return contract.kind === "plan" ? "vitrina-"+contract.store_id : upgradeReference(contract.id);
}
function verifyRemote(remote: Remote, contract: ProviderContract): string {
  if (!/^sub_[a-zA-Z0-9_]+$/.test(remote.id) ||
      remote.customer !== contract.customer_ref ||
      remote.externalReference !== contractReference(contract) ||
      Math.round(remote.value * 100) !== contract.monthly_cents ||
      remote.cycle !== "MONTHLY" || remote.billingType !== "PIX" ||
      remote.deleted === true || remote.status === "EXPIRED" ||
      (contract.provider_id && remote.id !== contract.provider_id))
    throw new Error("Contrato divergente no Asaas; conciliação necessária.");
  return remote.id;
}

/** Reserves before POST; ambiguous responses keep the reservation for recovery. */
export async function ensureUpgradeProvider(contract: ProviderContract, deps: Dependencies): Promise<string> {
  if (contract.status === "canceled" || contract.cancel_at_period_end ||
      !Number.isSafeInteger(contract.monthly_cents) || contract.monthly_cents <= 0 ||
      !/^cus_[a-zA-Z0-9_]+$/.test(contract.customer_ref) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(contract.first_due_on))
    throw new Error("Contrato indisponível.");
  const reference = contractReference(contract);
  const customer = await deps.request<{id:string;externalReference?:string}>(`/customers/${encodeURIComponent(contract.customer_ref)}`);
  if (customer.id !== contract.customer_ref || customer.externalReference !== contract.store_id)
    throw new Error("Pagador não pertence à loja.");
  if (contract.provider_id) {
    return verifyRemote(await deps.request<Remote>(`/subscriptions/${encodeURIComponent(contract.provider_id)}`), contract);
  }
  const query = new URLSearchParams({ customer: contract.customer_ref, externalReference: reference, includeDeleted: "true", limit: "100" });
  const found = await deps.request<{data:Remote[];hasMore:boolean}>(`/subscriptions?${query}`);
  if (!Array.isArray(found.data) || found.hasMore !== false || found.data.length > 1)
    throw new Error("Busca inconclusiva ou duplicada; conciliação necessária.");
  if (found.data.length === 1) {
    const id = verifyRemote(found.data[0], contract);
    await deps.bind(id);
    return id;
  }
  if (contract.creating_since || contract.status !== "pending" || !(await deps.claim()))
    throw new Error("Criação em conciliação. Consulte novamente mais tarde.");
  // Never release the claim on a timeout, 5xx, or unknown response.
  const remote = await deps.request<Remote>("/subscriptions", {
    method: "POST", body: JSON.stringify({
      customer: contract.customer_ref, externalReference: reference,
      cycle: "MONTHLY", billingType: "PIX", value: contract.monthly_cents / 100,
      nextDueDate: contract.first_due_on,
    }),
  });
  const id = verifyRemote(remote, contract);
  await deps.bind(id);
  return id;
}
