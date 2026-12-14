import {test} from "node:test";
import assert from "node:assert/strict";
import {uploadMissingImportPhotos} from "../src/lib/catalog-import/parallel.ts";

const photo=(n)=>new File([new Uint8Array([n])],`${n}.webp`,{type:"image/webp"});
const photos=(n)=>new Map(Array.from({length:n},(_,i)=>[`image-${i}`,photo(i)]));
const sleep=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));

test("1,060 photos use at most four simultaneous uploads and each URL is retained",async()=>{
 const input=photos(1060),required=new Set(input.keys()),urls=new Map();
 let active=0,peak=0,uploaded=0;
 await uploadMissingImportPhotos(input,required,urls,async(file)=>{
  active++;peak=Math.max(peak,active);
  await Promise.resolve();
  active--;
  return `https://r2.invalid/${file.name}`;
 },()=>{uploaded++;},4);
 assert.equal(urls.size,1060);
 assert.equal(uploaded,1060);
 assert.equal(peak,4);
});

test("the next batch uploads only its missing photos",async()=>{
 const input=photos(5),urls=new Map([["image-0","https://r2.invalid/previous"]]);
 const sent=[];
 await uploadMissingImportPhotos(input,new Set(["image-0","image-2","image-4"]),urls,
 async file=>{sent.push(file.name);return `https://r2.invalid/${file.name}`;},
 ()=>{},4);
 assert.deepEqual(sent,["2.webp","4.webp"]);
 assert.equal(urls.get("image-0"),"https://r2.invalid/previous");
 assert.equal(urls.size,3);
});

test("failure settles in-flight uploads, preserves successes and never starts another batch",async()=>{
 const input=photos(12),urls=new Map(),received=[];
 let active=0,firstError=true;
 await assert.rejects(uploadMissingImportPhotos(
  input,new Set(input.keys()),urls,
  async file=>{
   active++;
   if(file.name==="0.webp"&&firstError){
    firstError=false;active--;throw Error("network error");
   }
   await sleep(6);active--;
   return `https://r2.invalid/${file.name}`;
  },(path)=>received.push(path),4,
 ),/network error/);
 assert.equal(active,0,"all already-started requests must finish before rejection");
 assert.ok(urls.size<=3,"never starts more requests after failure");
 await uploadMissingImportPhotos(input,new Set(input.keys()),urls,
  async file=>`https://r2.invalid/${file.name}`,()=>{},4);
 assert.equal(urls.size,12,"retry continues without discarding completed photos");
});

test("source uses completed batch receipts before planning upload and commits each batch",async()=>{
 const fs=await import("node:fs/promises");
 const source=await fs.readFile(new URL("../src/components/merchant/catalog-import.tsx",import.meta.url),"utf8");
 assert.match(source,/completed=new Set/);
 assert.match(source,/pending=batches.filter/);
 const upload=source.indexOf("await uploadMissingImportPhotos(");
 const commit=source.indexOf('db.rpc("commercial_import_catalog_atomic"');
 assert.ok(upload>=0&&commit>upload);
 assert.match(source,/for\(const \[index,batch\] of pending.entries\(\)\)/);
});

test("never forces a refresh-token rotation on every photo",async()=>{
 const fs=await import("node:fs/promises");
 const source=await fs.readFile(new URL("../src/lib/media.ts",import.meta.url),"utf8");
 const start=source.indexOf("async function importRequest(");
 const end=source.indexOf("export async function uploadImportImage(",start);
 const segment=source.slice(start,end);
 assert.match(segment,/db.auth.getSession\(\)/);
 assert.doesNotMatch(segment,/db.auth.refreshSession\(\)/);
});
