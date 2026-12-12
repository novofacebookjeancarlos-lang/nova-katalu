import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatBillingDate, formatBillingMoney, subscriptionLabel, canChoosePlan,
  findRenewalInvoice, safeAsaasInvoiceUrl,
} from "../src/features/platform-subscription/plan-account.ts";

test("planos: vigência inclusiva, data legível, dinheiro e situações reais", () => {
  const lastDay = new Date("2026-12-31T02:59:00Z"); // 30 dez, 23:59 São Paulo
  const nextDay = new Date("2026-12-31T03:01:00Z");
  const active = { status: "active", paidUntil: "2026-12-30", monthlyCents: 2990, hasProvider: false };
  assert.equal(subscriptionLabel(active, lastDay), "Ativo");
  assert.equal(subscriptionLabel(active, nextDay), "Vencido");
  assert.equal(subscriptionLabel({ ...active, status: "late" }, lastDay), "Em atraso");
  assert.equal(subscriptionLabel({ ...active, status: "canceled" }, lastDay), "Cancelado");
  assert.equal(subscriptionLabel({ ...active, status: "pending" }, lastDay), "Aguardando pagamento");
  assert.equal(subscriptionLabel(null), "Não contratado");
  assert.equal(formatBillingDate("2026-12-30"), "30/12/2026");
  assert.equal(formatBillingDate(null), "—");
  assert.equal(formatBillingMoney(2990), "R$ 29,90");
});

test("planos: mudança só é oferecida antes da primeira cobrança", () => {
  const overview = {
    store: { id: "shop", slug: "shop", mode: "storefront", onboardingStep: 6 },
    subscription: null, pendingCharge: null, charges: [], plans: [], sandbox: true,
  };
  assert.equal(canChoosePlan(overview), true);
  assert.equal(canChoosePlan({ ...overview, subscription: {
    status: "pending", monthlyCents: 2990, hasProvider: false, paidUntil: null,
  } }), true);
  assert.equal(canChoosePlan({ ...overview, subscription: {
    status: "active", monthlyCents: 2990, hasProvider: false, paidUntil: "2026-12-30",
  } }), false);
  assert.equal(canChoosePlan({ ...overview, subscription: {
    status: "pending", monthlyCents: 2990, hasProvider: true, paidUntil: null,
  } }), false);
  assert.equal(canChoosePlan({ ...overview, store: { ...overview.store, onboardingStep: 7 } }), false);
});

test("renovação: somente cobrança mensal existente e URL Asaas confiável", () => {
  const existing = [
    { status: "RECEIVED", dueDate: "2026-12-01", invoiceUrl: "https://sandbox.asaas.com/i/paga" },
    { status: "PENDING", dueDate: "2027-01-01", invoiceUrl: "https://sandbox.asaas.com/i/janeiro" },
    { status: "OVERDUE", dueDate: "2026-12-01", invoiceUrl: "https://sandbox.asaas.com/i/dezembro" },
  ];
  assert.equal(findRenewalInvoice(existing)?.dueDate, "2026-12-01");
  assert.equal(findRenewalInvoice([{ status: "RECEIVED", dueDate: "2026-12-01" }]), null);
  assert.equal(safeAsaasInvoiceUrl(existing[2].invoiceUrl), existing[2].invoiceUrl);
  assert.equal(safeAsaasInvoiceUrl("https://www.asaas.com/i/real", "production"), "https://www.asaas.com/i/real");
  assert.equal(safeAsaasInvoiceUrl("https://sandbox.asaas.com/i/test", "production"), null);
  assert.equal(safeAsaasInvoiceUrl("https://www.asaas.com.evil.example/i/real", "production"), null);
  assert.equal(subscriptionLabel({ status: "active", paidUntil: "2099-01-01", monthlyCents: 2990,
    hasProvider: true, environmentMismatch: true }), "Revisão necessária");
  for (const bad of [
    "http://sandbox.asaas.com/i/id", "https://sandbox.asaas.com.evil.test/i/x",
    "javascript:alert(1)", "https://www.asaas.com/i/real", "https://other.test/i/x", "https://x:y@sandbox.asaas.com/i/id",
  ]) assert.equal(safeAsaasInvoiceUrl(bad), null);
});
