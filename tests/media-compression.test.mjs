import test from "node:test";
import assert from "node:assert/strict";
import { compressCatalogImage } from "../src/lib/media-compression.ts";

test("imagem original é mantida sem APIs de canvas do navegador", async () => {
  const img = new File(["teste"], "foto.png", { type: "image/png" });
  assert.strictEqual(await compressCatalogImage(img), img);
});
