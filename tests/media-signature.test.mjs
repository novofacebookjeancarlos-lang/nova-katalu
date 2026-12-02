import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesImageSignature } from "../src/lib/image-types.ts";

const bytes = (...values) => Uint8Array.from(values);
test("upload não aceita HTML ou executáveis rotulados como imagem", () => {
  const html = new TextEncoder().encode("<script>alert('x')</script>");
  for (const type of ["image/jpeg","image/png","image/webp","image/avif"]) {
    assert.equal(matchesImageSignature(type,html),false,type);
    assert.equal(matchesImageSignature(type,bytes()),false,type);
  }
});
test("assinaturas comuns de formatos permitidos são identificadas", () => {
  assert.equal(matchesImageSignature("image/jpeg",bytes(0xff,0xd8,0xff,0xe0)),true);
  assert.equal(matchesImageSignature("image/png",bytes(137,80,78,71,13,10,26,10)),true);
  assert.equal(matchesImageSignature("image/webp",new TextEncoder().encode("RIFFabcdWEBP")),true);
  assert.equal(matchesImageSignature("image/avif",bytes(0,0,0,24,...new TextEncoder().encode("ftypavif"),0,0,0,0)),true);
  assert.equal(matchesImageSignature("image/png",bytes(0xff,0xd8,0xff,0xe0)),false);
});
