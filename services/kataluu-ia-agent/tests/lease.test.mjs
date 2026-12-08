import test from "node:test";
import assert from "node:assert/strict";
import { LeaseGuard } from "../src/lease/guard.ts";

function fixture() {
  let mono = 0, wall = 1000, stopped = 0;
  const clock = { monotonic: () => mono, wall: () => wall };
  const start = LeaseGuard.stamp(clock);
  const guard = new LeaseGuard("1", { epoch: "1", validForMs: 45000 }, start,
    () => { stopped++; }, 10000, clock);
  return { guard, advance: (ms) => { mono += ms; wall += ms; },
    suspend: (ms) => { wall += ms; }, stopped: () => stopped };
}
test("valid lease allows send; expiry closes socket once", async () => {
  const f = fixture();
  assert.equal(await f.guard.send(async () => "sent"), "sent");
  f.advance(35000);
  await assert.rejects(f.guard.send(async () => assert.fail("external send")), /WA_LEASE_LOST/);
  f.guard.close();
  assert.equal(f.stopped(), 1);
});
test("wall time catches machine suspension", () => {
  const f = fixture();
  f.suspend(36000);
  assert.equal(f.guard.canSend(), false);
  assert.equal(f.stopped(), 1);
});
test("renewal after expiry cannot resurrect old socket", () => {
  const f = fixture();
  const request = f.guard.beginRenewal();
  f.advance(36000);
  assert.equal(f.guard.commitRenewal(request, { epoch: "1", validForMs: 45000 }), false);
  assert.equal(f.stopped(), 1);
});
test("renewal is measured from request, not receipt; stale response ignored", () => {
  const f = fixture();
  f.advance(5000);
  const request = f.guard.beginRenewal();
  f.advance(15000);
  assert.equal(f.guard.commitRenewal(request, { epoch: "1", validForMs: 45000 }), true);
  assert.equal(f.guard.commitRenewal(request, { epoch: "1", validForMs: 45000 }), false);
  f.advance(20000);
  assert.equal(f.guard.canSend(), false);
});
test("different fencing epoch closes current socket", () => {
  const f = fixture();
  assert.equal(f.guard.commitRenewal(f.guard.beginRenewal(), { epoch: "2", validForMs: 45000 }), false);
  assert.equal(f.stopped(), 1);
});
test("no concurrent renewal; transient failure never extends deadline", () => {
  const f = fixture();
  const request = f.guard.beginRenewal();
  assert.throws(() => f.guard.beginRenewal(), /WA_LEASE_UNAVAILABLE/);
  f.guard.renewalFailed(request);
  f.advance(35000);
  assert.equal(f.guard.canSend(), false);
});
