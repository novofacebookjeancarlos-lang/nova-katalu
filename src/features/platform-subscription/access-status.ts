/** Data de negócio do faturamento em São Paulo, independente do fuso do navegador. */
export function saoPauloDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** paid_until é inclusivo; status nunca é inferido de pagamento iniciado. */
export type BetaGrant = {valid_from: string; valid_until: string; revoked_at: string | null};
export function betaAllowsAccess(grant: BetaGrant | null | undefined, now: Date = new Date()): boolean {
  if (!grant || grant.revoked_at) return false;
  const beginning = Date.parse(grant.valid_from), end = Date.parse(grant.valid_until);
  return Number.isFinite(beginning) && Number.isFinite(end)
    && beginning <= now.getTime() && end > now.getTime();
}

export function subscriptionAllowsAccess(
  subscription: { status: string; paid_until: string | null } | null | undefined,
  now: Date = new Date(),
): boolean {
  return subscription?.status === "active" &&
    typeof subscription.paid_until === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(subscription.paid_until) &&
    subscription.paid_until >= saoPauloDate(now);
}
