import { test } from "node:test";
import assert from "node:assert/strict";
import { getOrCreateAsaasCustomer } from "../src/features/platform-subscription/asaas-customer.server.ts";

const storeId = "5a92c928-7c41-4b59-a91a-25dad4b99bb0";
const identity = { name: "Ateliê de Teste", cpfCnpj: "123.456.789-09", email: "teste@example.test" };

function fakeDb() {
  const row = { store_id: storeId, kind: "plan", customer_ref: null, customer_creating_since: null };
  return {
    row,
    from(table) {
      assert.equal(table, "subscriptions");
      let update = null;
      const filters = [];
      const query = {
        select() { return this; },
        update(value) { update = value; return this; },
        eq(name, value) { filters.push([name, value]); return this; },
        is(name, value) { filters.push([name, value]); return this; },
        single() { return Promise.resolve(run()); },
        maybeSingle() { return Promise.resolve(run()); },
        then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
      };
      function run() {
        if (filters.some(([key, value]) => row[key] !== value)) return { data: null, error: null };
        if (update) Object.assign(row, update);
        return { data: { ...row }, error: null };
      }
      return query;
    },
  };
}

test("Asaas: recuperação e criação seguras do pagador sandbox", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.ASAAS_SANDBOX_KEY;
  process.env.ASAAS_SANDBOX_KEY = "fake-sandbox-key";
  let posts = 0;
  const reply = (data, status = 200) => Response.json(data, { status });
  try {
    const recovered = fakeDb();
    globalThis.fetch = async (url, init) => {
      assert.match(String(url), /api-sandbox\.asaas\.com\/v3\/customers/);
      if (init?.method === "POST") throw Error("Não deveria criar um pagador existente.");
      return reply({ data: [{ id: "cus_existing", externalReference: storeId }], hasMore: false });
    };
    assert.equal(await getOrCreateAsaasCustomer(recovered, storeId, identity), "cus_existing");
    assert.equal(recovered.row.customer_ref, "cus_existing");

    const fresh = fakeDb();
    globalThis.fetch = async (url, init) => {
      if (init?.method === "POST") {
        posts++;
        const fields = JSON.parse(init.body);
        assert.equal(fields.externalReference, storeId);
        assert.equal(fields.cpfCnpj, "12345678909");
        return reply({ id: "cus_created", externalReference: storeId });
      }
      return reply({ data: [], hasMore: false });
    };
    assert.equal(await getOrCreateAsaasCustomer(fresh, storeId, identity), "cus_created");
    assert.equal(posts, 1);
    assert.equal(fresh.row.customer_creating_since, null);

    const rejected = fakeDb();
    globalThis.fetch = async (_url, init) => init?.method === "POST"
      ? reply({ errors: [{ code: "invalid_document" }] }, 422)
      : reply({ data: [], hasMore: false });
    await assert.rejects(getOrCreateAsaasCustomer(rejected, storeId, identity), /recusados/);
    assert.equal(rejected.row.customer_creating_since, null, "rejeição 422 não deve travar novo CPF");

    const ambiguous = fakeDb();
    posts = 0;
    globalThis.fetch = async (_url, init) => {
      if (init?.method === "POST") { posts++; throw new TypeError("network timeout"); }
      return reply({ data: [], hasMore: false });
    };
    await assert.rejects(getOrCreateAsaasCustomer(ambiguous, storeId, identity), /timeout/);
    assert.notEqual(ambiguous.row.customer_creating_since, null);
    await assert.rejects(getOrCreateAsaasCustomer(ambiguous, storeId, identity), /conciliação/);
    assert.equal(posts, 1, "timeout não pode criar um segundo pagador");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.ASAAS_SANDBOX_KEY;
    else process.env.ASAAS_SANDBOX_KEY = originalKey;
  }
});
