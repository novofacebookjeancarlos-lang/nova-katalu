import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runProductDeletion} from "../src/components/merchant/bulk-product-delete.ts";
import {confirmedR2Deletions,validProductMediaKeys} from "../src/features/commerce/product-media-delete-r2.server.ts";
const shop="12345678-1234-4123-8123-123456789000";
const one="vitrina-media/"+shop+"/product/12345678-1234-4123-8123-123456789001.webp";
const two="vitrina-media/"+shop+"/product/12345678-1234-4123-8123-123456789002.jpg";
test("select all 1000 products sends bounded 50-item batches",async()=>{
 const ids=Array.from({length:1000},(_,i)=>String(i)),calls=[],progress=[];
 const result=await runProductDeletion(ids,async batch=>{
  calls.push(batch);
  return {deleted:batch,blocked:[],missing:[],cleanupPending:false};
 },n=>progress.push(n));
 assert.equal(calls.length,20);
 assert.ok(calls.every(batch=>batch.length===50));
 assert.equal(result.deleted.length,1000);
 assert.equal(result.unconfirmed,0);
 assert.equal(progress.at(-1),1000);
});
test("mixed deletion reports protected orders, missing items and pending media",async()=>{
 const result=await runProductDeletion(["a","b","c"],async()=>({deleted:["a"],blocked:["b"],missing:["c"],cleanupPending:true}));
 assert.deepEqual(result,{deleted:["a"],blocked:["b"],missing:["c"],cleanupPending:true,unconfirmed:0});
});
test("ambiguous network failure never claims later batches succeeded",async()=>{
 const ids=Array.from({length:101},(_,i)=>String(i));let calls=0;
 const result=await runProductDeletion(ids,async batch=>{
  if(++calls===2)throw Error("lost response");
  return {deleted:batch,blocked:[],missing:[],cleanupPending:false};
 });
 assert.equal(calls,2);assert.equal(result.deleted.length,50);assert.equal(result.unconfirmed,51);
});
test("malformed or foreign result fails closed",async()=>{
 const result=await runProductDeletion(["a","b"],async()=>({deleted:["a","foreign"],blocked:[],missing:[],cleanupPending:false}));
 assert.equal(result.deleted.length,0);assert.equal(result.unconfirmed,2);
});
test("R2 cleanup accepts only definitive product media belonging to the selected shop",()=>{
 assert.deepEqual(validProductMediaKeys(shop,[one,one,two,one.replace("/product/","/logo/"),
  one.replace(shop,"22345678-1234-4123-8123-123456789000"),one+"/../anything"]),[one,two]);
});
test("HTTP 200 with a per-key R2 error never confirms an unsuccessful deletion",()=>{
 const xml="<DeleteResult><Deleted><Key>"+one+"</Key></Deleted><Error><Key>"+two+"</Key><Code>AccessDenied</Code></Error><Deleted><Key>foreign</Key></Deleted></DeleteResult>";
 assert.deepEqual(confirmedR2Deletions(xml,[one,two]),[one]);
 assert.deepEqual(confirmedR2Deletions("<Error>unavailable</Error>",[one]),[]);
});
test("permanent deletion remains independent of import and billing",()=>{
 const sql=readFileSync("supabase/migrations/20261214224000_merchant_bulk_product_delete.sql","utf8");
 const ui=readFileSync("src/components/merchant/bulk-product-editor.tsx","utf8");
 const route=readFileSync("src/routes/api.media.ts","utf8");
 assert.match(sql,/DELETE FROM public\.products p WHERE p\.store_id=shop AND p\.id=item/);
 assert.match(sql,/EXCEPTION WHEN foreign_key_violation/);
 assert.match(sql,/storefront_verify_owner_session/);
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/state IN \('deleting','deleted'\)/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.merchant_bulk_delete_products.* TO service_role/);
 assert.doesNotMatch(sql,/GRANT EXECUTE ON FUNCTION public\.merchant_bulk_delete_products.* TO authenticated/);
 assert.match(ui,/Excluir produtos definitivamente/);
 assert.match(ui,/Confirmo a exclusão definitiva/);
 assert.match(route,/case "delete_products":return deleteProducts/);
 assert.match(route,/case "import_stage":return stageImportImage/);
});
