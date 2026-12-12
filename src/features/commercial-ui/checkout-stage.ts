import type { CommercialState } from "./contracts";

export type CheckoutStage = "choose" | "review" | "payment" | "account";

/** Presentation only: the server remains the authority for commercial access. */
export function checkoutStage(rights: CommercialState | null, hasQuote: boolean, accepted: boolean): CheckoutStage {
  if (rights?.allowed) return "account";
  if (accepted || rights?.pendingOperations?.some(op => op.kind === "initial")) return "payment";
  if (rights?.subscriptionId || rights?.pendingOperations?.length) return "account";
  return hasQuote ? "review" : "choose";
}
