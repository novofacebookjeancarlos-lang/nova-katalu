import { test } from "node:test";
import assert from "node:assert/strict";
import { saveDeliveryMode } from "../src/features/storefront-checkout/delivery-mode-client.ts";

const args = { shop: "fixture", mode: "payment_only", expected_mode: null };
const denied = { data: null, error: { code: "42501" } };

function client(nextUser, first = denied) {
  const calls = [];
  const session = id => ({ user: { id } });
  return {
    calls,
    db: {
      auth: {
        getSession: async () => ({ data: { session: session("owner") } }),
        refreshSession: async () => {
          calls.push("refresh");
          return { data: { session: nextUser ? session(nextUser) : null }, error: null };
        },
      },
      rpc: async (name, payload) => {
        assert.equal(name, "save_checkout_delivery_mode");
        assert.deepEqual(payload, args);
        calls.push("save");
        return calls.length === 1 ? first : { data: args.mode, error: null };
      },
    },
  };
}

test("renews the same user's session and retries the denied save once", async () => {
  const { db, calls } = client("owner");
  assert.equal((await saveDeliveryMode(db, args)).data, args.mode);
  assert.deepEqual(calls, ["save", "refresh", "save"]);
});

test("does not retry after changing accounts or when the conflict is not authorization", async () => {
  const other = client("other");
  assert.equal(await saveDeliveryMode(other.db, args), denied);
  assert.deepEqual(other.calls, ["save", "refresh"]);
  const conflict = client("owner", { data: null, error: { code: "P0001" } });
  await saveDeliveryMode(conflict.db, args);
  assert.deepEqual(conflict.calls, ["save"]);
});
