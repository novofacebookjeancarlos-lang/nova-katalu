import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { readBackup } from "../src/lib/catalog-import/archive.ts";

const manifest = {
  version: 1,
  categories: [{ external_id: "c", name: "Roupas", image: "a.webp" }],
  products: [{
    name: "Camisa", category_external_id: "c", price: 19.9, images: ["a.webp"],
    variants: [{ combination: { Cor: "Azul", Tamanho: "M" }, stock: 4, price: 24.9, image: "a.webp" }],
  }],
};

test("lê backup Katálu v1 e reaproveita a mesma foto em produto e variação", async () => {
  const input = new File([zipSync({
    "catalogo.json": strToU8(JSON.stringify(manifest)), "images/a.webp": strToU8("RIFF0000WEBP"),
  })], "catalogo.zip");
  const backup = await readBackup(input);
  assert.equal(backup.products[0].price_cents, 1990);
  assert.equal(backup.products[0].variants[0].label, "Azul / M");
  assert.equal(backup.products[0].variants[0].stock, 4);
  assert.equal(backup.photos.size, 1);
  assert.deepEqual(backup.categoryPhotos, [{name:"Roupas", photo:"a.webp"}]);
  assert.equal(backup.products[0].variants[0].price_cents,2490);
  assert.match(backup.digest, /^[0-9a-f]{64}$/);
  await assert.rejects(
    readBackup(new File([JSON.stringify(manifest)], "catalogo.json")),
    /Foto ausente/,
  );
});

test("rejeita foto inválida, ausente e caminho inseguro", async () => {
  const make = entries => new File([zipSync(entries)], "catalogo.zip");
  const json = strToU8(JSON.stringify(manifest));
  await assert.rejects(readBackup(make({"catalogo.json":json,"a.webp":Uint8Array.of(1,2,3)})), /Formato de foto inválido/);
  await assert.rejects(readBackup(make({"catalogo.json":json})), /Foto ausente/);
  await assert.rejects(readBackup(make({"catalogo.json":json,"../a.webp":strToU8("RIFF0000WEBP")})), /Caminho inválido/);
});
