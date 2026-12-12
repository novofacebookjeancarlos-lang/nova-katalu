import assert from "node:assert/strict";
import test from "node:test";
import { MarketplaceFault } from "../src/features/marketplace/contract.ts";
import { admitMarketplaceWebhook, publishableQuantity, runMarketplaceBatch, stockEventKey } from "../src/features/marketplace/engine.server.ts";
import { account, fakeAdapter, fakePorts, order, webhook } from "./fixtures/marketplace-fake.mjs";

const setup = () => {
  const f = fakeAdapter(), db = fakePorts([account("store-a", "seller-a"), account("store-b", "seller-b")]);
  const admit = (seller, event, key, valid = true) => admitMarketplaceWebhook(f.adapter, db.ports, "sandbox", webhook(seller, event, key, valid));
  const run = limit => runMarketplaceBatch(f.adapter, db.ports, "sandbox", { limit, now: () => db.ctx.now });
  return { ...f, ...db, admit, run };
};
test("assinatura inválida e conta desconhecida não entram na inbox mock", async () => {
  const s = setup();
  assert.equal(await s.admit("seller-a", "e1", "o1", false), "invalid");
  assert.equal(await s.admit("seller-x", "e2", "o2"), "denied");
  assert.equal(s.jobs.length, 0);
});
test("entrega duplicada e novo evento do mesmo pedido não duplicam efeito mock", async () => {
  const s = setup(); s.snapshots.set("o1", order("seller-a", "o1"));
  assert.equal(await s.admit("seller-a", "e1", "o1"), "queued");
  assert.equal(await s.admit("seller-a", "e1", "o1"), "duplicate");
  await s.admit("seller-a", "e2", "o1");
  assert.equal((await s.run()).completed, 2);
  assert.equal(s.orders.size, 1); assert.equal(s.effects.size, 1); assert.equal(s.balances.get("store-a"), 0);
});
test("dois workers mock e dois pedidos concorrentes no último item", async () => {
  const s = setup(); s.snapshots.set("o1", order("seller-a", "o1")); s.snapshots.set("o2", order("seller-a", "o2"));
  await s.admit("seller-a", "e1", "o1"); await s.admit("seller-a", "e2", "o2");
  await Promise.all([s.run(1), s.run(1)]);
  assert.equal(s.balances.get("store-a"), 0); assert.equal(s.effects.size, 1);
  assert.equal(s.jobs.filter(j => j.state === "quarantined" && j.code === "STOCK_REVIEW").length, 1);
});
test("token expirado passa pelo broker mock, não pelo adapter", async () => {
  const s = setup(); s.expired.add("seller-a"); s.snapshots.set("o1", order("seller-a", "o1"));
  await s.admit("seller-a", "e1", "o1"); await s.run();
  assert.equal(s.ctx.refreshes, 1); assert.equal(s.ctx.accessCalls, 1);
});
test("429 pausa canal e ambiente, sem consumir segundo job durante cooldown", async () => {
  const s = setup();
  s.snapshots.set("o1", order("seller-a", "o1")); s.snapshots.set("o2", order("seller-b", "o2"));
  s.failures.set("o1", new MarketplaceFault("RATE_LIMIT", 120));
  await s.admit("seller-a", "e1", "o1"); await s.admit("seller-b", "e2", "o2");
  assert.equal((await s.run()).claimed, 1);
  assert.equal(s.ctx.cooldown, 121000); assert.equal((await s.run()).claimed, 0);
  assert.equal(s.jobs[1].attempts, 0);
  s.ctx.now = 121001; assert.equal((await s.run()).completed, 2);
});
test("identidade cruzada e revogação não causam efeitos nem expõem credencial", async () => {
  const s = setup(); s.snapshots.set("foreign", order("seller-b", "foreign"));
  await s.admit("seller-a", "e1", "foreign"); await s.run();
  assert.equal(s.jobs[0].code, "IDENTITY_MISMATCH"); assert.equal(s.effects.size, 0);
  await s.admit("seller-a", "e2", "foreign");
  s.connections.set("seller-a", account("store-b", "seller-a"));
  const before = s.ctx.accessCalls;
  await s.run(); assert.equal(s.jobs[1].code, "CONNECTION_DENIED");
  assert.equal(s.ctx.accessCalls, before); assert.equal(s.balances.get("store-b"), 1);
});
test("falha após efeito no meio do lote retoma sem duplicar venda mock", async () => {
  const s = setup();
  s.snapshots.set("o1", order("seller-a", "o1")); s.snapshots.set("o2", order("seller-b", "o2"));
  s.ctx.failAfterApply.add("o1");
  await s.admit("seller-a", "e1", "o1"); await s.admit("seller-b", "e2", "o2");
  const result = await s.run(); assert.equal(result.completed, 1); assert.equal(result.deferred, 1);
  assert.equal(s.effects.size, 2); s.ctx.now = 40000; await s.run();
  assert.equal(s.effects.size, 2); assert.equal(s.orders.size, 2); assert.equal(s.jobs[0].state, "done");
});
test("cancelamento financeiro não devolve saldo; devolução física mock é idempotente", async () => {
  const s = setup();
  for (const [state, event, returnId] of [["sold","e1"], ["canceled","e2"], ["return_inspected","e3","r1"], ["return_inspected","e4","r1"]]) {
    s.snapshots.set("o1", order("seller-a", "o1", state, returnId));
    await s.admit("seller-a", event, "o1"); await s.run();
    assert.equal(s.balances.get("store-a"), state === "return_inspected" ? 1 : 0);
  }
  assert.equal(s.effects.size, 2);
});
test("margem de estoque é projeção e chave de efeito inclui conta, ambiente e ação", () => {
  assert.equal(publishableQuantity(9, 2, 1, 1, 4), 1);
  assert.equal(publishableQuantity(1, 2, 0, 0, 0), 0);
  assert.throws(() => publishableQuantity(-1, 0, 0, 0, 0), MarketplaceFault);
  const a = account("store-a", "seller-a");
  assert.notEqual(stockEventKey(a, "o1", "sale"), stockEventKey(a, "o1", "return", "r1"));
  assert.notEqual(stockEventKey(a, "o1", "sale"), stockEventKey({ ...a, environment: "production" }, "o1", "sale"));
});
test("lote limita cinco jobs; limite maior falha sem claim", async () => {
  const s = setup();
  for (let i=0;i<6;i++) { s.snapshots.set("o"+i, order("seller-a","o"+i,"observe")); await s.admit("seller-a","e"+i,"o"+i); }
  await assert.rejects(s.run(6), RangeError);
  assert.equal((await s.run()).claimed, 5); assert.equal(s.jobs[5].attempts, 0);
});
