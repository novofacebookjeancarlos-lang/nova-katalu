import { test } from "node:test";
import assert from "node:assert/strict";
import { saoPauloDate, subscriptionAllowsAccess } from "../src/features/platform-subscription/access-status.ts";

test("vigência da assinatura usa data inclusiva de São Paulo, não UTC do navegador", () => {
  const lastHour = new Date("2026-12-02T02:59:00Z");
  const nextDay = new Date("2026-12-02T03:01:00Z");
  assert.equal(saoPauloDate(lastHour), "2026-12-01");
  assert.equal(saoPauloDate(nextDay), "2026-12-02");
  const paid = { status: "active", paid_until: "2026-12-01" };
  assert.equal(subscriptionAllowsAccess(paid, lastHour), true);
  assert.equal(subscriptionAllowsAccess(paid, nextDay), false);
  assert.equal(subscriptionAllowsAccess({ ...paid, status: "pending" }, lastHour), false);
  assert.equal(subscriptionAllowsAccess({ ...paid, status: "suspended" }, lastHour), false);
  assert.equal(subscriptionAllowsAccess({ ...paid, paid_until: null }, lastHour), false);
  assert.equal(subscriptionAllowsAccess(null, lastHour), false);
});

