import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { readProductPage, selectMatchingProducts, readSelectedProducts } from "../src/components/merchant/product-list-read.ts";

function client(result) {
  const calls = [];
  const db = createClient("https://fixture.supabase.co", "test-key", {
    auth: { persistSession: false },
    global: { fetch: async (url, init) => {
      const request = { url: new URL(url), headers: new Headers(init.headers), body: init.body };
      calls.push(request);
      return result(request);
    } },
  });
  return { db, calls };
}

const filters = { query: 'A, "B"', category: "category", visibility: "visible", sort: "price" };
test("merchant listing asks for only page 2 and matches variant SKU separately", async () => {
  const { db, calls } = client(request => request.url.pathname.endsWith("/rpc/merchant_product_page")
    ? Response.json({ code:"PGRST202" }, { status:404 })
    : Response.json([{ id: "product-51", variants: [] }], {
    headers: { "Content-Range": "50-50/51" },
  }));
  const signal = new AbortController().signal;
  const { rows, hasNext } = await readProductPage(db, "shop", filters, 2, signal);
  assert.equal(hasNext, false);
  assert.equal(rows[0].id, "product-51");
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(calls[0].body), {
    shop:"shop",page_offset:50,category:"category",visibility:"visible",sort_by:"price",phrase:'A, "B"'
  });
  const q = calls[1].url.searchParams;
  assert.equal(q.get("store_id"), "eq.shop");
  assert.equal(q.get("offset"), "50");
  assert.equal(q.get("limit"), "51");
  assert.equal(q.get("visible"), "eq.true");
  assert.equal(q.get("order"), "price_cents.asc,id.asc");
  assert.match(q.get("select"), /matching_variants:variants\(\)/);
  assert.match(q.get("or"), /matching_variants.not.is.null/);
  assert.doesNotMatch(q.get("select"), /description|attributes|cost_cents/);
});

test("select all fetches only identifiers and bulk editing checks current membership of the selection", async () => {
  const { db, calls } = client(() => Response.json([{ id: "a" }]));
  assert.deepEqual(await selectMatchingProducts(db, "shop", { ...filters, query: "" }), ["a"]);
  assert.equal(calls[0].url.searchParams.get("select"), "id");
  await assert.rejects(readSelectedProducts(db, "shop", ["a", "missing"]), /seleção mudou/i);
});
