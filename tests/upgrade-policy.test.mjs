import { test } from "node:test";
import assert from "node:assert/strict";
import { monthlyDuePreview, upgradeGraceUntil, upgradeAllowsAccess } from "../src/features/platform-subscription/upgrade-policy.ts";

const base = { status: "active", paid_until: "2027-01-03" };
const paid = { status: "active", paid_until: "2026-12-09", renewal_due_on: "2026-12-10", cancel_at_period_end: false };
const at = value => new Date(value);

test("upgrade tolera os dias 11 a 13 e suspende na virada do dia 14 em Brasília", () => {
  assert.equal(upgradeGraceUntil(paid.renewal_due_on), "2026-12-13");
  assert.equal(upgradeAllowsAccess(base, paid, true, at("2026-12-14T02:59:59Z")), true);
  assert.equal(upgradeAllowsAccess(base, paid, true, at("2026-12-14T03:00:00Z")), false);
  assert.equal(upgradeAllowsAccess(base, { ...paid, status: "late" }, true, at("2026-12-12T12:00:00Z")), true);
});

test("flag, base, pagamento inicial e suspensão são obrigatórios", () => {
  const now = at("2026-12-10T12:00:00Z");
  assert.equal(upgradeAllowsAccess(base, paid, false, now), false);
  assert.equal(upgradeAllowsAccess({ ...base, status: "suspended" }, paid, true, now), false);
  assert.equal(upgradeAllowsAccess({ ...base, paid_until: "2026-12-09" }, paid, true, now), false);
  assert.equal(upgradeAllowsAccess(base, null, true, now), false);
  for (const status of ["pending", "suspended", "canceled"])
    assert.equal(upgradeAllowsAccess(base, { ...paid, status }, true, now), false);
  assert.equal(upgradeAllowsAccess(base, { ...paid, paid_until: null }, true, now), false);
  assert.equal(upgradeAllowsAccess(base, { ...paid, paid_until: "2026-02-31" }, true, now), false);
});

test("cancelamento ao fim do período não concede dias de tolerância", () => {
  const canceled = { ...paid, cancel_at_period_end: true };
  assert.equal(upgradeAllowsAccess(base, canceled, true, at("2026-12-10T02:59:59Z")), true);
  assert.equal(upgradeAllowsAccess(base, canceled, true, at("2026-12-10T03:00:00Z")), false);
});

test("regularização confirmada restaura cobertura, sem alterar o plano", () => {
  const now = at("2026-12-14T12:00:00Z");
  assert.equal(upgradeAllowsAccess(base, paid, true, now), false);
  assert.equal(upgradeAllowsAccess(base, { ...paid, paid_until: "2027-01-09", renewal_due_on: "2027-01-10" }, true, now), true);
});

test("prévia mensal preserva âncora e limita meses curtos", () => {
  assert.equal(monthlyDuePreview("2027-01-31", 31), "2027-02-28");
  assert.equal(monthlyDuePreview("2027-02-28", 31), "2027-03-31");
  assert.equal(monthlyDuePreview("2028-01-31", 31), "2028-02-29");
  assert.equal(monthlyDuePreview("2026-12-10", 10), "2027-01-10");
  assert.throws(() => monthlyDuePreview("2026-02-31", 31));
  assert.throws(() => monthlyDuePreview("2026-12-10", 0));
});

test("fatura futura ou vencimento ausente não prolonga cobertura", () => {
  const now = at("2026-12-11T12:00:00Z");
  for (const renewal_due_on of [null, "2027-01-10", "2026-12-08"])
    assert.equal(upgradeAllowsAccess(base, { ...paid, renewal_due_on }, true, now), false);
});
