import {test} from "node:test";
import assert from "node:assert/strict";
import {privatePreviewPath,publicMediaPath} from "../src/features/security-foundation/private-preview-path.ts";
const shop="94000000-0000-4000-8000-000000000001";
const key="vitrina-media/"+shop+"/product/94000000-0000-4000-8000-000000000010.webp";
test("same-tenant preview is routed to same-origin proxy",()=>{
 const path="/api/media?"+new URLSearchParams({key});
 assert.equal(privatePreviewPath("https://other.invalid"+path,shop),path);
 assert.equal(privatePreviewPath(path,shop),path);
 assert.equal(privatePreviewPath(path,"94000000-0000-4000-8000-000000000002"),null);
 assert.equal(privatePreviewPath(path+"&key=other",shop),null);
 assert.equal(privatePreviewPath("https://example.invalid/photo.webp",shop),null);
});

test("legacy R2 links route through the same protected endpoint, foreign hosts remain unchanged",()=>{
 const old="https://img.kataluu.com.br/"+key;
 const path="/api/media?"+new URLSearchParams({key});
 assert.equal(publicMediaPath(old),path);
 assert.equal(privatePreviewPath(old,shop),path);
 assert.equal(publicMediaPath("https://img.kataluu.com.br.evil.invalid/"+key),"https://img.kataluu.com.br.evil.invalid/"+key);
 assert.equal(publicMediaPath(old+"?x=1"),old+"?x=1");
});
