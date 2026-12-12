import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { readBackup, maxArchiveBytes, maxExpandedBytes, maxArchiveFileCount } from "../src/lib/catalog-import/archive.ts";
import { planCatalogImportBatches } from "../src/lib/catalog-import/chunks.ts";
import { maxProductsPerBackup,maxCategoriesPerBackup } from "../src/lib/catalog-import/manifest.ts";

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
    /O ZIP não contém uma única foto correspondente/,
  );
});

test("rejeita foto inválida, ausente e caminho inseguro", async () => {
  const make = entries => new File([zipSync(entries)], "catalogo.zip");
  const json = strToU8(JSON.stringify(manifest));
  await assert.rejects(readBackup(make({"catalogo.json":json,"a.webp":Uint8Array.of(1,2,3)})), /Confira o formato da foto/);
  await assert.rejects(readBackup(make({"catalogo.json":json})), /O ZIP não contém uma única foto correspondente/);
  await assert.rejects(readBackup(make({"catalogo.json":json,"../a.webp":strToU8("RIFF0000WEBP")})), /nome ou caminho de arquivo inválido/);
});

test("aceita o volume do primeiro ZIP completo: 41 fotos e 44 variantes", async () => {
  const names = Array.from({length:41}, (_,i) => "produtos/foto-"+i+".webp");
  const variants = Array.from({length:44}, (_,i) => ({combination:{Cor:"Cor "+Math.floor(i/4),Tamanho:["PP","P","M","G"][i%4]},stock:1000,price:159.90,image:names[i%41],sku:"TEST-"+i}));
  const data = {version:1,categories:[{external_id:"b",name:"Biquínis",image:names[0]}],products:[{name:"Produto teste",category_external_id:"b",price:299.98,sale_price:159.90,images:names,variants}]};
  const backup = await readBackup(new File([zipSync({"catalogo.json":strToU8(JSON.stringify(data)),...Object.fromEntries(names.map(n=>[n,strToU8("RIFF0000WEBP")]))})],"completo.zip"));
  assert.equal(backup.photos.size,41);
  assert.equal(backup.products[0].photos.length,41);
  assert.equal(backup.products[0].variants.length,44);
  assert.equal(backup.products[0].variants.reduce((sum,v)=>sum+v.stock,0),44000);
  assert.equal(backup.products[0].sale_price_cents,15990);
  assert.deepEqual(backup.categoryPhotos,[{name:"Biquínis",photo:names[0]}]);
});

test("permite backup ZIP de 150 MB, recusa acima e preserva teto de extração", async () => {
  assert.equal(maxArchiveBytes, 150 * 1024 * 1024);
  assert.equal(maxExpandedBytes, 360 * 1024 * 1024);
  // Avoid creating a 150 MB fixture in every CI run: the fake size tests the
  // boundary while the actual parser processes an authentic, valid ZIP.
  const small = zipSync({ "catalogo.json": strToU8(JSON.stringify({
    version: 1, categories: [], products: [{ name: "Teste", price: 10, images: [] }],
  })) });
  const atLimit = new File([small], "catalogo.zip");
  Object.defineProperty(atLimit, "size", { value: maxArchiveBytes });
  assert.equal((await readBackup(atLimit)).products.length, 1);

  const tooLarge = new File([small], "catalogo.zip");
  Object.defineProperty(tooLarge, "size", { value: maxArchiveBytes + 1 });
  await assert.rejects(readBackup(tooLarge), /Use um backup de até 150 MB/);
});

test("ZIP suporta 1.000 produtos em lotes idempotentes de 100 sem duplicação",async()=>{
 assert.equal(maxProductsPerBackup,1000);
 assert.equal(maxCategoriesPerBackup,100);
 assert.equal(maxArchiveFileCount,6200);
 const rows=Array.from({length:1000},(_,i)=>({name:"Produto "+i,price:19.9,images:[]}));
 const bytes=zipSync({"catalogo.json":strToU8(JSON.stringify({version:1,categories:[],products:rows}))});
 const parsed=await readBackup(new File([bytes],"mil-produtos.zip"));
 assert.equal(parsed.products.length,1000);
 const batches=await planCatalogImportBatches(parsed.products,parsed.digest);
 assert.equal(batches.length,10);
 assert.deepEqual(batches.map(b=>b.products.length),Array(10).fill(100));
 assert.equal(new Set(batches.map(b=>b.digest)).size,10);
 assert.deepEqual((await planCatalogImportBatches(parsed.products,parsed.digest)).map(b=>b.digest),batches.map(b=>b.digest));
 const over=zipSync({"catalogo.json":strToU8(JSON.stringify({version:1,categories:[],products:[...rows,rows[0]]}))});
 await assert.rejects(readBackup(new File([over],"limite.zip")),/1 a 1000 produtos/);
 const single=await planCatalogImportBatches([{name:"Produto"}],parsed.digest);
 assert.equal(single[0].digest,parsed.digest,"old one-batch import retains digest compatibility");
});
