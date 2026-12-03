import { test } from "node:test";
import assert from "node:assert/strict";
import { calculatePlan } from "../src/features/platform-subscription/personalized-pricing/calculate-plan.ts";
import { pricingConfig } from "../src/features/platform-subscription/personalized-pricing/pricing.config.ts";

const productLimits = [50, 150, 500, 1000, 2000, 5000, 10000];
const photoLimits = [5, 10, 20, 30];
// Independent expected commercial totals, including the upward ,90 rule.
const expected = {
  catalogo: [
    [1490,1590,1590,1690], [1590,1690,1690,1790], [1690,1790,1790,1890],
    [1890,1890,1990,2090], [1990,2090,2090,2190], [2190,2190,2290,2390],
    [2290,2390,2390,2490],
  ],
  loja: [
    [1990,2090,2190,2290], [2190,2290,2390,2490], [2290,2390,2490,2590],
    [2490,2590,2690,2790], [2790,2890,2990,3090], [2990,3090,3190,3290],
    [3190,3290,3390,3490],
  ],
};
const videoHosts = [[undefined,0],[10,490],[30,990],[100,1990]];
const videoViews = [[3000,990],[10000,2490],[30000,5990]];

for (const tipo of ["catalogo", "loja"]) {
  test(`28 combinações do plano ${tipo} e 252 combinações com vídeo`, () => {
    for (const [p, faixaProdutos] of productLimits.entries()) {
      for (const [f, faixaFotos] of photoLimits.entries()) {
        const selection = Object.freeze({ tipo, faixaProdutos, faixaFotos });
        const quote = calculatePlan(selection);
        assert.equal(quote.subtotalPlano, expected[tipo][p][f]);
        assert.equal(quote.total, quote.subtotalPlano);
        assert.equal(quote.base + quote.adicionalProdutos + quote.adicionalFotos + quote.ajusteArredondamento, quote.subtotalPlano);
        assert.equal(quote.total % 100, 90);
        assert.deepEqual(quote.limites, { maxProdutos: faixaProdutos, maxFotosPorProduto: faixaFotos, maxVideos: 0, maxViewsMes: 0 });
        assert.equal(quote.priceTableVersion, pricingConfig.version);
        assert.deepEqual(calculatePlan(selection), quote);
        for (const [videoHospedagem, hostCents] of videoHosts.slice(1)) {
          for (const [views, viewCents] of videoViews) {
            const addOn = calculatePlan({ ...selection, videoHospedagem, videoViews: views });
            assert.equal(addOn.videoHospedagem, hostCents);
            assert.equal(addOn.videoViews, viewCents);
            assert.equal(addOn.subtotalVideo, hostCents + viewCents);
            assert.equal(addOn.total, quote.total + hostCents + viewCents);
            assert.equal(addOn.limites.maxVideos, videoHospedagem);
            assert.equal(addOn.limites.maxViewsMes, views);
          }
        }
      }
    }
  });
}

test("rejeita valores arbitrários, tipos errados e pacotes de vídeo incompletos", () => {
  const valid = { tipo: "catalogo", faixaProdutos: 50, faixaFotos: 5 };
  for (const selection of [
    null, [], 50, {}, { ...valid, tipo: "storefront" },
    { ...valid, tipo: "constructor" }, { ...valid, faixaProdutos: "50" },
    { ...valid, faixaProdutos: 51 }, { ...valid, faixaProdutos: 10001 },
    { ...valid, faixaFotos: 31 }, { ...valid, faixaFotos: NaN },
    { ...valid, videoHospedagem: 10 }, { ...valid, videoViews: 3000 },
    { ...valid, videoHospedagem: 0, videoViews: 0 },
    { ...valid, videoHospedagem: 10, videoViews: 30001 },
    { ...valid, videoHospedagem: null, videoViews: null },
    { ...valid, total: 1 }, { ...valid, preco: 1 },
  ]) assert.throws(() => calculatePlan(selection));
});
