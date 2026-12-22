import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {zipSync,strToU8} from "fflate";
import {footballDemo} from "../src/features/storefront/demo/football.ts";
import {showroomProduct} from "../src/features/storefront/layouts/premium-showroom/catalog-adapter.ts";
import {readBackup} from "../src/lib/catalog-import/archive.ts";
import manifest from "../src/features/storefront/demo/football-catalog.json" with {type:"json"};
test("demo de futebol independente: 20 clubes, 40 fotos reais e variantes por tamanho",()=>{
 const demo=footballDemo();
 assert.equal(demo.slug,"~futebol");assert.equal(demo.id,"demo");
 assert.equal(demo.theme.layoutId,"premium-showroom");
 assert.equal(demo.products.length,20);
 assert.deepEqual(demo.categories,["Clubes brasileiros","Clubes internacionais"]);
 for(const category of demo.categories)assert.equal(demo.products.filter(p=>p.category===category).length,10);
 for(const p of demo.products){
  assert.equal(p.photos.length,2);
  assert.equal(p.variants.length,5);
  const art=showroomProduct(p,true);
  assert.equal(art.kind,"jersey");
  assert.equal(art.images[art.colors[0].id].front,p.photos[0]);
  assert.equal(art.images[art.colors[0].id].back,p.photos[1]);
  assert.notEqual(p.photos[0],p.photos[1]);
  for(const path of p.photos){
   const bytes=readFileSync(new URL("../public"+path,import.meta.url));
   assert.equal(bytes.toString("ascii",8,12),"WEBP");
   assert(bytes.length>10000);
  }
 }
});
test("ZIP real de 20 camisas e 100 variantes passa no importador canônico",async()=>{
 const files={"catalogo.json":strToU8(JSON.stringify(manifest))};
 for(const p of manifest.products)for(const path of p.images)files[path]=readFileSync(new URL("../public/store-demos/futebol/"+path,import.meta.url));
 const backup=await readBackup(new File([zipSync(files,{level:0})],"catalogo-futebol.zip"));
 assert.equal(backup.products.length,20);assert.equal(backup.photos.size,40);
 assert.equal(backup.products.flatMap(p=>p.variants).length,100);
 for(const p of backup.products){assert.equal(p.rail_views.length,1);assert.equal(p.rail_views[0].back,p.photos[1]);assert(p.variants.every(v=>v.photo===p.photos[0]));}
});
