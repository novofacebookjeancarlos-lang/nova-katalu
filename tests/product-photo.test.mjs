import test from "node:test";
import assert from "node:assert/strict";
import { productPhoto, variantPhotoIndex } from "../src/lib/product-photo.ts";
const first={id:"a",photo:null};
const second={id:"b",photo:"https://example.com/variant.webp"};
const product={photos:["https://example.com/cover.webp"],variants:[first,second]};
test("variant image takes priority, then cover",()=> {
  assert.equal(productPhoto(product,second),second.photo);
  assert.equal(productPhoto(product,first),product.photos[0]);
});
test("variant-only product and empty photos have safe fallbacks",()=> {
  assert.equal(productPhoto({...product,photos:[]}),second.photo);
  assert.equal(productPhoto({photos:[],variants:[first]}),undefined);
  assert.equal(productPhoto(undefined),undefined);
});
test("index uses only variants belonging to loaded products",()=> {
  const map=variantPhotoIndex([product]);
  assert.equal(map.get("a"),product.photos[0]);
  assert.equal(map.get("b"),second.photo);
  assert.equal(map.get("missing"),undefined);
});
