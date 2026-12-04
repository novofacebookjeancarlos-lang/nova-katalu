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
 const expected=baselineOnly?ledger.migrations:[...ledger.migrations,...pack.entries,...(pack.releaseFollowup?[pack.releaseFollowup]:[])];
 assert.deepEqual(actual,expected.map(x=>x.file).sort());
 for(const entry of expected){
  const bytes=await readFile("supabase/migrations/"+entry.file);
  assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),entry.blob,entry.file);
 }
 return historical.sort(); // Preserve the existing historical fixture ordering.
}
