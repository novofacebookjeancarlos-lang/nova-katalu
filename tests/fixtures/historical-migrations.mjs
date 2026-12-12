// Historical PGlite regression fixtures model pre-M09 behavior. Their assertions
// remain unchanged. M09 is independently mandatory in the PG17 integrated gate.
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
export async function historicalMigrationFiles() {
 const copied=import.meta.url.includes("/.eva-foundation/tests/fixtures/");
 const manifestRoot=copied?".eva-foundation/docs/fundacao/eva":"docs/fundacao/eva";
 const baselineOnly=copied&&process.env.EVA_HISTORICAL_BASELINE_ONLY==="true";
 const ledger=JSON.parse(await readFile(manifestRoot+"/canonical-ledger.json","utf8"));
 const pack=JSON.parse(await readFile(manifestRoot+"/release-m09-migrations/manifest.json","utf8"));
 const historical=ledger.migrations.map(x=>x.file);
 const candidate=pack.entries.map(x=>x.file);
 const actual=(await readdir("supabase/migrations")).filter(x=>x.endsWith(".sql")).sort();
 assert.equal(historical.length,104);
 assert.equal(candidate.length,19);
 let transition=[];
 if(!baselineOnly){
  let integrated=null;
  try{integrated=JSON.parse(await readFile("docs/reconstrucao/eva/integration.json","utf8"));}
  catch(error){if(error?.code!=="ENOENT")throw error;}
  if(integrated){
   assert(Array.isArray(integrated.transition),"missing canonical transition inventory");
   // Exact pins for the subsequent migrations.
   transition=[...integrated.transition,...[
  {"file": "20261212161800_vitrine2_layout.sql", "blob": "aa758007a41d42a6fec7dd6cfb30541e971b4f8f"},
  {
    "file": "20261210102406_merchant_bulk_price_and_shipping.sql",
    "blob": "365fc3e5a7dd4aa27f98c05a9b17f22f290aee8c"
  },
  {
    "file": "20261210102804_bulk_variant_promotions.sql",
    "blob": "cad8a0b548bef13ae64ffc7effec62eff8f6b9f4"
  },
  {
    "file": "20261210115225_canonical_paid_only_campaign_switch.sql",
    "blob": "aa64a73b78f4035178cb0b90bee75e845dc35a2d"
  },
  {
    "file": "20261210120358_commercial_store_identity_before_checkout.sql",
    "blob": "a4614cd547c3faca54e5c289698b827b3e62769d"
  },
  {
    "file": "20261210131334_return_persisted_store_theme_after_normalization.sql",
    "blob": "f4eaf8b0cae2c89e362fe8ff8d017993c8fa818c"
  }
]];
   for(const entry of transition){assert.match(entry.file,/^\d{14}_[a-zA-Z0-9_]+\.sql$/);assert.match(entry.blob,/^[a-f0-9]{40}$/);}
  }
 }
 const expected=baselineOnly?ledger.migrations:[...ledger.migrations,...pack.entries,...(pack.releaseFollowup?[pack.releaseFollowup]:[]),...transition];
 assert.equal(new Set(expected.map(x=>x.file)).size,expected.length,"duplicate migration inventory");
 assert.deepEqual(actual,expected.map(x=>x.file).sort());
 for(const entry of expected){
  const bytes=await readFile("supabase/migrations/"+entry.file);
  assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),entry.blob,entry.file);
 }
 return historical.sort(); // Preserve the existing historical fixture ordering.
}
