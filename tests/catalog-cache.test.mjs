import test from "node:test";
import assert from "node:assert/strict";
import { readCachedPublicCatalog } from "../src/features/storefront/catalog-cache.ts";

function fakeEdgeCache() {
  const values = new Map();
  let time = 0;
  return {
    cache: {
      async match(request) {
        const value = values.get(request.url);
        return value && value.until > time ? value.response.clone() : undefined;
      },
      async put(request, response) {
        const seconds = Number(response.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1] ?? 0);
        values.set(request.url, { response: response.clone(), until: time + seconds * 1000 });
      },
    },
    advance(ms) { time += ms; },
    entries() { return values.size; },
  };
}

test("mesma loja: primeira leitura consulta, segunda reutiliza cache", async () => {
  const edge = fakeEdgeCache();
  let calls = 0;
  const loader = async () => { calls++; return { slug: "a", products: [] }; };
  const first = await readCachedPublicCatalog("a", loader, { enabled: true, cache: edge.cache });
  const next = await readCachedPublicCatalog("a", loader, { enabled: true, cache: edge.cache });
  assert.equal(first.cacheStatus, "MISS");
  assert.equal(next.cacheStatus, "HIT");
  assert.equal(calls, 1);
});

test("lojas distintas nunca compartilham chave de cache", async () => {
  const edge = fakeEdgeCache();
  const a = await readCachedPublicCatalog("loja-a", async () => ({ slug: "loja-a" }), { enabled: true, cache: edge.cache });
  const b = await readCachedPublicCatalog("loja-b", async () => ({ slug: "loja-b" }), { enabled: true, cache: edge.cache });
  assert.equal(a.catalog.slug, "loja-a");
  assert.equal(b.catalog.slug, "loja-b");
  assert.equal(edge.entries(), 2);
});

test("cache expira e reconsulta; resultado negativo tem TTL menor", async () => {
  const edge = fakeEdgeCache();
  let calls = 0;
  const load = async () => { calls++; return null; };
  await readCachedPublicCatalog("sumiu", load, { enabled: true, cache: edge.cache });
  edge.advance(29_000);
  await readCachedPublicCatalog("sumiu", load, { enabled: true, cache: edge.cache });
  assert.equal(calls, 1);
  edge.advance(2_000);
  await readCachedPublicCatalog("sumiu", load, { enabled: true, cache: edge.cache });
  assert.equal(calls, 2);
});

test("flag desligada ignora cache e permite erros reais", async () => {
  const edge = fakeEdgeCache();
  let calls = 0;
  await readCachedPublicCatalog("a", async () => { calls++; return { slug: "a" }; }, { enabled: false, cache: edge.cache });
  await readCachedPublicCatalog("a", async () => { calls++; return { slug: "a" }; }, { enabled: false, cache: edge.cache });
  assert.equal(calls, 2);
  assert.equal(edge.entries(), 0);
  await assert.rejects(() => readCachedPublicCatalog("a", async () => { throw new Error("db indisponível"); }, { enabled: true, cache: edge.cache }), /db indisponível/);
});

test("falha na API de cache não impede leitura de dados reais", async () => {
  const cache = { match: async () => { throw new Error("cache fora"); }, put: async () => { throw new Error("cache fora"); } };
  const result = await readCachedPublicCatalog("a", async () => ({ products: [1] }), { enabled: true, cache });
  assert.deepEqual(result.catalog, { products: [1] });
});
