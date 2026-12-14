import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {strToU8,zipSync} from "fflate";
import {readZipIndex,planZipImport,prepareImportBatch,verifyAndExtractPhoto} from "../src/features/commerce/mobile-import-zip.server.ts";
import {archiveKey,archivePartSize,archiveMaxBytes} from "../src/features/commerce/mobile-import-r2.server.ts";
import {productionWorkerConfig} from "../scripts/fundacao/configure-production-worker.mjs";
const shop="12345678-1234-4123-8123-123456789001",job="12345678-1234-4123-8123-123456789002";
const validWebp=new Uint8Array([82,73,70,70,12,0,0,0,87,69,66,80,86,80,56,32,0,0,0,0]);
const manifest=(photos=true)=>({version:1,
 categories:[{external_id:"ct",name:"Calçados",image:photos?"img/thumb.webp":undefined}],
 products:[{name:"Tênis teste",category_external_id:"ct",price:99.9,images:photos?["img/thumb.webp"]:[],
 variants:[{combination:{Tamanho:"40"},stock:3,price:99.9,image:photos?"img/thumb.webp":undefined}]}]});
function fixture(entries){
 const bytes=zipSync(entries,{level:0});
 const storage={bytes:async(_key,first,last)=>bytes.slice(first,last+1)};
 return {storage,bytes,digest:createHash("sha256").update(bytes).digest("hex")};
}
test("identifica e valida ZIP com referências de imagem sem carregar tudo em memória",async()=>{
 const z=fixture({"catalogo.json":strToU8(JSON.stringify(manifest())),"img/thumb.webp":validWebp});
 const idx=await readZipIndex(z.storage,"archive",z.bytes.length);
 assert.equal(idx.length,2);
 const plan=await planZipImport(z.storage,"archive",z.bytes.length,shop,job,z.digest);
 assert.equal(plan.products.length,1);
 assert.equal(plan.photos.length,1);
 assert.equal(plan.categories[0],"Calçados");
 assert.deepEqual(await verifyAndExtractPhoto(z.storage,"archive",plan.photos[0]),validWebp);
 const batch=prepareImportBatch(plan,0);
 assert.equal(batch.digest,z.digest);
 assert.equal(batch.products[0].variants[0].stock,3);
 assert.match(batch.products[0].photos[0],/app\.kataluu\.com\.br\/api\/media/);
 assert.match(batch.categoryPhotos[0].photo,/vitrina-media%2F/);
 assert.equal(new Set([batch.products[0].photos[0],batch.categoryPhotos[0].photo]).size,1);
});
test("não exige foto em ZIP com manifesto e produtos válidos",async()=>{
 const z=fixture({"catalogo.json":strToU8(JSON.stringify(manifest(false)))});
 const plan=await planZipImport(z.storage,"archive",z.bytes.length,shop,job,z.digest);
 assert.equal(plan.photos.length,0);
 assert.equal(prepareImportBatch(plan,0).products[0].photos.length,0);
});
test("bloqueia caminho inseguro no ZIP",async()=>{
 const z=fixture({"catalogo.json":strToU8(JSON.stringify(manifest(false))),"../other.webp":validWebp});
 await assert.rejects(readZipIndex(z.storage,"archive",z.bytes.length),/ARCHIVE_UNSAFE_PATH/);
});
test("a mesma foto referenciada várias vezes não é gravada duas vezes",async()=>{
 const z=fixture({"catalogo.json":strToU8(JSON.stringify(manifest())),"img/thumb.webp":validWebp});
 const one=await planZipImport(z.storage,"archive",z.bytes.length,shop,job,z.digest);
 const two=await planZipImport(z.storage,"archive",z.bytes.length,shop,job,z.digest);
 assert.equal(one.photos.length,1);
 assert.equal(one.photos[0].finalKey,two.photos[0].finalKey);
});
test("preserva modalidade antiga, evita Supabase Storage e configura fila separada",()=>{
 const ui=readFileSync("src/components/merchant/catalog-import.tsx","utf8");
 const worker=readFileSync("src/features/commerce/mobile-import-worker.server.ts","utf8");
 const sql=readFileSync("supabase/migrations/20261214200000_catalog_mobile_archive_jobs.sql","utf8");
 const config=productionWorkerConfig({triggers:{crons:["*/15 * * * *","0 6 * * *"]}});
 assert.match(ui,/uploadMissingImportPhotos/);
 assert.match(ui,/commercial_import_catalog_atomic/);
 assert.match(ui,/MobileZipImport/);
 assert.match(worker,/catalog_archive_commit_batch/);
 assert.doesNotMatch(worker,/storage\.from|supabase\.storage/);
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.catalog_archive_commit_batch.* TO service_role/);
 assert.doesNotMatch(sql,/GRANT EXECUTE.* TO authenticated/);
 assert.equal(config.queues.producers[0].binding,"KATALU_IMPORT_QUEUE");
 assert.equal(config.queues.consumers[0].max_batch_size,1);
 assert.equal(archivePartSize,5242880);
 assert.equal(archiveMaxBytes,157286400);
 assert.equal(archiveKey(shop,job),"vitrina-zip-import/"+shop+"/"+job+".zip");
});
