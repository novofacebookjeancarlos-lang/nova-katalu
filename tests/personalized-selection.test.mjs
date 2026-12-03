import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultSelection, encodeSelection, decodeSelection, nextSelection, previewHref, restorePreview, storePreview } from "../src/features/platform-subscription/personalized-pricing/selection.ts";
import { calculatePlan } from "../src/features/platform-subscription/personalized-pricing/calculate-plan.ts";

test("seleção transportada entre subdomínios sem preço ou dados pessoais", () => {
  const selection = { tipo: "loja", faixaProdutos: 500, faixaFotos: 10, videoHospedagem: 30, videoViews: 10000 };
  const url = new URL(previewHref("https://app.example.test/?area=acesso&modo=cadastro", selection));
  assert.equal(url.searchParams.get("modo"), "cadastro");
  assert.deepEqual(decodeSelection(url.searchParams.get("simulacao")), selection);
  assert.equal(calculatePlan(selection).total, 6370);
});
test("rejeita seleção adulterada e pacote incompleto", () => {
  for (const invalid of [null, {}, "catalogo.50.5.10.0", "loja.10001.5.0.0", "loja.50.31.0.0", "loja.50.5.0.0.1", "catalogo.50.5.0.0&total=1"]) assert.equal(decodeSelection(invalid), undefined);
  assert.deepEqual(decodeSelection(encodeSelection(defaultSelection)), defaultSelection);
});
test("próxima faixa preserva os outros limites e respeita o teto", () => {
  assert.deepEqual(nextSelection(defaultSelection,"products"), {...defaultSelection,faixaProdutos:150});
  assert.deepEqual(nextSelection(defaultSelection,"photos"), {...defaultSelection,faixaFotos:10});
  assert.equal(nextSelection({...defaultSelection,faixaProdutos:10000},"products"), undefined);
  assert.deepEqual(nextSelection({...defaultSelection,faixaFotos:30},"photos"),{...defaultSelection,faixaFotos:50});
  assert.deepEqual(nextSelection({...defaultSelection,faixaFotos:50},"photos"),{...defaultSelection,faixaFotos:100});
  assert.equal(nextSelection({...defaultSelection,faixaFotos:100},"photos"), undefined);
  assert.deepEqual(decodeSelection("catalogo.50.100.0.0"),{...defaultSelection,faixaFotos:100});
});
test("rascunho expira e preço nunca é restaurado do armazenamento", () => {
  const now=100000;
  const raw=storePreview(defaultSelection,now);
  assert.deepEqual(restorePreview(raw,now+1),defaultSelection);
  assert.equal(restorePreview(raw,now+7*24*60*60*1000),undefined);
  assert.equal(restorePreview(raw.replace("personalized-2026-12-03-v3","personalized-2026-12-03-v2"),now),undefined);
  assert.equal(restorePreview("invalid",now),undefined);
});
