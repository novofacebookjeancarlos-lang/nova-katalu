import {test} from "node:test";
import assert from "node:assert/strict";
import {parseR2List,aggregateR2} from "../src/features/control/r2-inventory.ts";
const id="10000000-0000-4000-8000-000000000001";
const entry=(key,size)=>`<Contents><Key>${key}</Key><Size>${size}</Size></Contents>`;
const page=(items,more=false,token="")=>`<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><EncodingType>url</EncodingType><KeyCount>${items.length}</KeyCount><IsTruncated>${more}</IsTruncated>${items.join("")}${more?`<NextContinuationToken>${token}</NextContinuationToken>`:""}</ListBucketResult>`;
test("R2 inventory decodes keys, preserves cursor and aggregates actual byte sizes",()=>{
 const a=parseR2List(page([entry(encodeURIComponent("vitrina-media/"+id+"/product/a.webp"),1024)],true,"abc&amp;def"));
 const b=parseR2List(page([entry(encodeURIComponent("vitrina-media/"+id+"/logo/b.webp"),2048)]));
 assert.equal(a.next,"abc&def");assert.equal(b.next,null);
 const result=aggregateR2([...a.entries,...b.entries]);
 assert.deepEqual(result,{objects:2,bytes:3072,groups:[{id,objects:2,bytes:3072}]});
});
test("R2 inventory fails closed on malformed responses, wrong prefixes and missing cursor",()=>{
 assert.throws(()=>parseR2List("<Error>Access denied</Error>"));
 assert.throws(()=>parseR2List(page([entry("another-prefix",1)])));
 assert.throws(()=>parseR2List(page([entry("vitrina-media/a",-1)])));
 assert.throws(()=>parseR2List(page([],true)));
 assert.throws(()=>parseR2List(page([]).replace("<KeyCount>0","<KeyCount>1")));
});
