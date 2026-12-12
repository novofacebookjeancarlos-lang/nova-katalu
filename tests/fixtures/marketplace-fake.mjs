// TEST ONLY: deliberately in-memory; not an implementation of production RPCs.
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { MarketplaceFault } from "../../src/features/marketplace/contract.ts";
import { stockEventKey } from "../../src/features/marketplace/engine.server.ts";

export const account = (storeId, accountId) => ({ storeId, channel: "mercado_livre", environment: "sandbox", accountId });
export const order = (accountId, externalOrderId, state = "sold", returnId) => ({
  accountId, environment: "sandbox", externalOrderId, version: state, state,
  totalCents: 1000, lines: [{ externalListingId: "listing-fixture", externalVariantId: "", quantity: 1, unitPriceCents: 1000 }],
  ...(returnId ? { returnId } : {}),
});
const sign = body => createHmac("sha256", "public-test-fixture-not-a-secret").update(body).digest("hex");
export function webhook(accountId, eventKey, resourceKey, valid = true) {
  const body = JSON.stringify({ accountId, environment: "sandbox", eventKey, resourceKey });
  return new Request("https://fixture.invalid/integrations/webhook", {
    method: "POST", body, headers: { "x-fixture-signature": valid ? sign(body) : "0".repeat(64) },
  });
}
export function fakeAdapter() {
  const snapshots = new Map(), failures = new Map();
  const adapter = {
    channel: "mercado_livre",
    async verifyWebhook(request) {
      const body = await request.text();
      const given = request.headers.get("x-fixture-signature") ?? "";
      if (!/^[a-f0-9]{64}$/.test(given) ||
        !timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(sign(body), "hex"))) return null;
      return JSON.parse(body);
    },
    async fetchOrder(_access, _scope, key) {
      const error = failures.get(key);
      if (error) { failures.delete(key); throw error; }
      const snapshot = snapshots.get(key);
      if (!snapshot) throw new MarketplaceFault("INVALID_PROVIDER_DATA");
      return snapshot;
    },
    async execute() { throw new MarketplaceFault("UNSUPPORTED_OPERATION"); },
  };
  return { adapter, snapshots, failures };
}

export function fakePorts(scopes) {
  const jobs = [], effects = new Map(), orders = new Map(), balances = new Map();
  const connections = new Map(scopes.map(scope => [scope.accountId, scope]));
  const denied = new Set(), expired = new Set();
  const ctx = { now: 1000, cooldown: 0, refreshes: 0, accessCalls: 0, failAfterApply: new Set() };
  for (const scope of scopes) balances.set(scope.storeId, 1);
  const ports = {
    async resolveAccount(channel, environment, id) {
      const scope = connections.get(id);
      return scope?.channel === channel && scope.environment === environment ? scope : null;
    },
    async allowed(scope) { return !denied.has(scope.storeId); },
    async admit(scope, event) {
      if (jobs.some(job => job.scope.storeId === scope.storeId &&
          job.scope.accountId === scope.accountId && job.scope.environment === scope.environment &&
          job.scope.channel === scope.channel && job.jobKey === event.eventKey)) return "duplicate";
      jobs.push({ id: randomUUID(), scope, kind: "webhook", jobKey: event.eventKey,
        resourceKey: event.resourceKey, attempts: 0, state: "queued", retryAt: 0 });
      return "queued";
    },
    async claim(channel, environment) {
      if (ctx.cooldown > ctx.now) return null;
      const row = jobs.find(j => j.scope.channel === channel && j.scope.environment === environment &&
        ["queued", "retry"].includes(j.state) && j.retryAt <= ctx.now);
      if (!row) return null;
      row.state = "processing"; row.leaseId = randomUUID(); row.attempts++;
      return { ...row };
    },
    async getAccess(scope) {
      ctx.accessCalls++;
      if (expired.delete(scope.accountId)) ctx.refreshes++;
      return "fixture-access-only";
    },
    async reconcileOrder(job, snapshot) {
      const orderId = JSON.stringify([job.scope.storeId, job.scope.accountId, snapshot.externalOrderId]);
      const state = orders.get(orderId);
      const action = snapshot.state === "sold" ? "sale" :
        snapshot.state === "return_inspected" ? "return" : null;
      if (action) {
        const event = stockEventKey(job.scope, snapshot.externalOrderId, action, snapshot.returnId);
        if (effects.has(event)) return "already_applied";
        const balance = balances.get(job.scope.storeId);
        if ((action === "sale" && (state === "sold" || state === "return_inspected" || balance < 1)) ||
            (action === "return" && state !== "sold" && state !== "canceled")) return "needs_review";
        if (action === "return" && !effects.has(stockEventKey(job.scope, snapshot.externalOrderId, "sale"))) return "needs_review";
        balances.set(job.scope.storeId, balance + (action === "sale" ? -1 : 1));
        effects.set(event, true);
      }
      orders.set(orderId, snapshot.state);
      if (ctx.failAfterApply.delete(job.resourceKey)) throw Error("fixture: commit response lost");
      return "applied";
    },
    async finish(job, result) {
      const row = jobs.find(j => j.id === job.id && j.leaseId === job.leaseId && j.state === "processing");
      if (!row) return false;
      row.state = result.state; row.leaseId = undefined; row.code = result.code;
      row.retryAt = result.retryAt ?? 0;
      if (result.cooldownUntil) ctx.cooldown = result.cooldownUntil;
      return true;
    },
  };
  return { ports, jobs, effects, orders, balances, connections, denied, expired, ctx };
}
