import { test } from "node:test";
import assert from "node:assert/strict";
import { createTtlCache } from "../src/lib/ttl-cache.ts";

test("public cache shares one in-flight request per key and never mixes stores", async () => {
  const cache = createTtlCache(30_000);
  let release;
  let calls = 0;
  const load = () => {
    calls++;
    return new Promise(resolve => { release = resolve; });
  };
  const first = cache.get("store-a", load);
  const second = cache.get("store-a", load);
  release("Catalog A");
  assert.deepEqual(await Promise.all([first, second]), ["Catalog A", "Catalog A"]);
  assert.equal(await cache.get("store-a", load), "Catalog A");
  assert.equal(await cache.get("store-b", async () => "Catalog B"), "Catalog B");
  assert.equal(calls, 1);
});

test("failures, missing stores and expired results never suppress a fresh lookup", async () => {
  const cache = createTtlCache(0);
  await assert.rejects(cache.get("store", async () => { throw new Error("timeout"); }), /timeout/);
  assert.equal(await cache.get("store", async () => "catalog"), "catalog");
  assert.equal(await cache.get("store", async () => "updated"), "updated");

  const live = createTtlCache(30_000);
  assert.equal(await live.get("store", async () => null, data => data !== null), null);
  assert.equal(await live.get("store", async () => "published"), "published");
});
