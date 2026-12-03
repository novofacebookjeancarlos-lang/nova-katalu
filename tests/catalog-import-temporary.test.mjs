import test from "node:test";
import assert from "node:assert/strict";
import { createJob, changeJob, loadJob, settleJob, sweepImports, originalKey, importTtl, commitReconciliationGrace } from "../src/lib/catalog-import/temporary.ts";
class Bucket {
  rows = new Map(); seq = 0; fail = false;
  async put(key, value, opts) {
    const previous = this.rows.get(key);
    if (opts?.onlyIf?.etagMatches && previous?.etag !== opts.onlyIf.etagMatches) return null;
    if (opts?.onlyIf?.etagDoesNotMatch === "*" && previous) return null;
    const obj = { key, etag: String(++this.seq), uploaded: new Date(), json: async () => JSON.parse(value) };
    this.rows.set(key,obj); return obj;
  }
  async get(key) { return this.rows.get(key) ?? null; }
  async list({prefix}) { return { objects: [...this.rows.values()].filter(x=>x.key.startsWith(prefix)), truncated:false }; }
  async delete(key) { if (this.fail && key.startsWith("temporary/")) { this.fail=false; throw Error("temporary failure"); } this.rows.delete(key); }
}
const now = 1800000000000;
async function ready(bucket) {
  const job=await createJob(bucket,"shop","actor",now);
  await bucket.put(originalKey(job.job.id), "original");
  return changeJob(bucket,job,{status:"ready",digest:"hash"});
}
test("success, cancellation and definitive failure delete originals and intermediates but not media",async()=>{
  const bucket=new Bucket();
  await bucket.put("vitrina-media/shop/product/photo.jpg","photo");
  for (const status of ["success","cancelled","failed"]) {
    const current=await ready(bucket);
    await bucket.put("temporary/"+current.job.id+"/intermediate","intermediate");
    assert.equal(await settleJob(bucket,current,status,2),true);
    assert.equal(await bucket.get(originalKey(current.job.id)),null);
    assert.equal(await bucket.get("temporary/"+current.job.id+"/intermediate"),null);
    assert.equal((await (await bucket.get("history/"+current.job.id+".json")).json()).status,status);
  }
  assert.ok(await bucket.get("vitrina-media/shop/product/photo.jpg"));
});
test("abandoned uploads expire, stale processing cannot claim, orphan is removed",async()=>{
  const bucket=new Bucket();
  const current=await ready(bucket);
  const orphan=String(now)+"-"+crypto.randomUUID();
  await bucket.put(originalKey(orphan),"orphan");
  const summary=await sweepImports(bucket,now+importTtl);
  assert.equal(summary.expired,1); assert.equal(summary.orphans,1);
  assert.equal(await changeJob(bucket,current,{status:"committing"}),null);
  assert.equal(await bucket.get(originalKey(current.job.id)),null);
  assert.equal((await sweepImports(bucket,now+importTtl)).cleaned,0);
});
test("failed delete is retried; history survives repeated runs",async()=>{
  const bucket=new Bucket(); const current=await ready(bucket);
  bucket.fail=true;
  await settleJob(bucket,current,"success",2);
  assert.ok(await loadJob(bucket,current.job.id));
  assert.equal((await sweepImports(bucket,now+1)).cleaned,1);
  assert.equal(await loadJob(bucket,current.job.id),null);
  assert.equal((await (await bucket.get("history/"+current.job.id+".json")).json()).count,2);
});
test("commit claim and expiry are mutually exclusive; commit uses no original",async()=>{
  const bucket=new Bucket(); const current=await ready(bucket);
  const claimed=await changeJob(bucket,current,{status:"committing"});
  const summary=await sweepImports(bucket,now+importTtl);
  assert.equal(summary.pendingCommit,1); assert.equal(await bucket.get(originalKey(current.job.id)),null);
  assert.equal(await settleJob(bucket,claimed,"success",1),true);
  assert.equal((await (await bucket.get("history/"+current.job.id+".json")).json()).status,"success");
});

test("lost commit response cannot keep active metadata forever",async()=>{
  const bucket=new Bucket(); const current=await ready(bucket);
  const claimed=await changeJob(bucket,current,{status:"committing"});
  await bucket.put("temporary/"+current.job.id+"/intermediate","intermediate");
  const first=await sweepImports(bucket,now+importTtl);
  assert.equal(first.pendingCommit,1);
  assert.equal(await bucket.get("temporary/"+current.job.id+"/intermediate"),null);
  const second=await sweepImports(bucket,now+importTtl+commitReconciliationGrace);
  assert.equal(second.cleaned,1);
  assert.equal(await loadJob(bucket,current.job.id),null);
  assert.equal((await (await bucket.get("history/"+current.job.id+".json")).json()).status,"uncertain");
  assert.equal(await settleJob(bucket,claimed,"success",1),false);
});
