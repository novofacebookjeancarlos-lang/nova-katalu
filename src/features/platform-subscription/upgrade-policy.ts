import { saoPauloDate, subscriptionAllowsAccess } from "./access-status.ts";

export const upgradeKinds = ["domain", "bulk_ai", "google_feed", "erp_export"] as const;
export type UpgradeKind = typeof upgradeKinds[number];
export type UpgradeStatus = "pending" | "active" | "late" | "suspended" | "canceled";
export type UpgradeCoverage = {
  status: UpgradeStatus;
  paid_until: string | null;
  renewal_due_on: string | null;
  cancel_at_period_end: boolean;
};

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Data de cobrança inválida.");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new Error("Data de cobrança inválida.");
  return date;
}

/** Date-only arithmetic; grace covers the three calendar days after the renewal due date. */
export function upgradeGraceUntil(renewalDue: string): string {
  const date = parseDate(renewalDue);
  date.setUTCDate(date.getUTCDate() + 3);
  return date.toISOString().slice(0, 10);
}

/** Preview only. The provider's actual due date remains authoritative. */
export function monthlyDuePreview(currentDue: string, anchorDay: number): string {
  const date = parseDate(currentDue);
  if (!Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > 31)
    throw new Error("Dia de vencimento inválido.");
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const end = new Date(date.getTime());
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(anchorDay, end.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

/** Server policy; callers must load coverage from reconciled, tenant-scoped records. */
export function upgradeAllowsAccess(
  base: Parameters<typeof subscriptionAllowsAccess>[0],
  upgrade: UpgradeCoverage | null | undefined,
  enabled: boolean,
  now: Date = new Date(),
): boolean {
  if (!enabled || !subscriptionAllowsAccess(base, now) || !upgrade || !upgrade.paid_until) return false;
  if (upgrade.status !== "active" && upgrade.status !== "late") return false;
  const today = saoPauloDate(now);
  try {
    const end = parseDate(upgrade.paid_until);
    if (today <= upgrade.paid_until) return true;
    if (upgrade.cancel_at_period_end || !upgrade.renewal_due_on) return false;
    end.setUTCDate(end.getUTCDate() + 1);
    // Never grant grace from a future or unrelated invoice.
    if (end.toISOString().slice(0, 10) !== upgrade.renewal_due_on) return false;
    return today <= upgradeGraceUntil(upgrade.renewal_due_on);
  } catch { return false; }
}
