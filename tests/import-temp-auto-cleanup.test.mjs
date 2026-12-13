import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evictPromotedImportTemp} from "../src/features/commerce/media-temp-eviction.server.ts";
import {productionWorkerConfig} from "../scripts/fundacao/configure-production-worker.mjs";

const shop="12345678-1234-4123-8123-123456789000";
const other="12345678-1234-4123-8123-123456789011";
const op="12345678-1234-4123-8123-123456789001";
const image="12345678-1234-4123-8123-123456789002";
const key=`vitrina-import/${shop}/${op}/${image}.webp`;

test("confirms deletion only after a verified import temporary object was removed",async()=>{
 const calls=[];
 const done=async()=>{calls.push("confirmed");return true;};
 const store=async(path,options)=>{calls.push([path,options.method]);return new Response(null,{status:204});};
 assert.equal(await evictPromotedImportTemp(store,shop,key,done),true);
 assert.deepEqual(calls,[[key,"DELETE"],"confirmed"]);
});

test("an already missing temporary R2 object is a successful idempotent deletion",async()=>{
 let marked=0;
 assert.equal(await evictPromotedImportTemp(async()=>new Response(null,{status:404}),shop,key,async()=>{marked++;return true;}),true);
 assert.equal(marked,1);
});

test("never deletes published product media or a different shop's staging objects",async()=>{
 let touched=0;
 const store=async()=>{touched++;return new Response(null,{status:204});};
 const mark=async()=>{touched++;return true;};
 assert.equal(await evictPromotedImportTemp(store,shop,`vitrina-media/${shop}/product/${image}.webp`,mark),false);
 assert.equal(await evictPromotedImportTemp(store,shop,`vitrina-import/${other}/${op}/${image}.webp`,mark),false);
 assert.equal(await evictPromotedImportTemp(store,shop,key+"/../fake.webp",mark),false);
 assert.equal(touched,0);
});

test("failures do not mark uploads as deleted so cron may retry",async()=>{
 let marked=0;
 const mark=async()=>{marked++;return true;};
 assert.equal(await evictPromotedImportTemp(async()=>new Response(null,{status:503}),shop,key,mark),false);
 assert.equal(await evictPromotedImportTemp(async()=>{throw Error("network")},shop,key,mark),false);
 assert.equal(await evictPromotedImportTemp(async()=>new Response(null,{status:204}),shop,key,async()=>{throw Error("database")}),false);
 assert.equal(marked,0);
});

test("Cloudflare cron executes the import-only cleanup independently of optional secrets",()=>{
 const cron=readFileSync("src/features/platform-subscription/billing-cron.server.ts","utf8");
 const temporary=readFileSync("src/features/commerce/media-temporary.server.ts","utf8");
 const imported=readFileSync("src/components/merchant/catalog-import.tsx","utf8");
 assert.match(cron,/controller.cron==="0 6 \* \* \*"/);
 assert.match(cron,/await runImportTempCleanup\(\)/);
 assert.doesNotMatch(cron,/enabled:!!bindings.MEDIA_TEMP_GC_TOKEN/);
 assert.match(temporary,/export async function runImportTempCleanup/);
 assert.match(temporary,/max_batch:20/);
 assert.match(temporary,/MEDIA_IMPORT_IMAGE_LIMIT/);
 assert.match(temporary,/MEDIA_TEMP_RESERVE_FAILED/);
 const configured=productionWorkerConfig({triggers:{crons:["*/5 * * * *","*/15 * * * *"]}});
 assert.deepEqual(configured.triggers.crons,["*/15 * * * *","0 6 * * *"]);
 assert.equal(configured.triggers.crons.filter(x=>x==="0 6 * * *").length,1);
 assert.doesNotMatch(configured.triggers.crons.join(","),/\*\/5 \* \* \* \*/);
 assert.match(temporary,/evictPromotedImportTemp\(tmp,shop,key/);
 assert.match(temporary,/state:"deleted"/);
 assert.match(temporary,/state","promoted"/);
 assert.match(imported,/setBackup\(undefined\)/);
});

test("Supabase cleans only confirmed-deleted temporary registries after retry retention",()=>{
 const sql=readFileSync("supabase/migrations/20261213222607_media_temp_registry_retention.sql","utf8");
 const backend=readFileSync("src/features/commerce/media-temporary.server.ts","utf8");
 assert.match(sql,/state='deleted'/);
 assert.match(sql,/deleted_at < clock_timestamp\(\)-interval '24 hours'/);
 assert.match(sql,/current_setting\('request.jwt.claim.role',true\) IS DISTINCT FROM 'service_role'/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public.media_temp_purge_deleted/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public.media_temp_purge_deleted\(integer\) TO service_role/);
 assert.doesNotMatch(sql,/DELETE FROM public\.(?:products|variants|categories|catalog_imports)/);
 assert.match(backend,/db.rpc\("media_temp_purge_deleted"/);
});
