import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { typePairs, typePair } from "../src/features/storefront/config/identity.ts";

const file = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("each of the twelve typography choices has a genuinely different heading typeface", () => {
 assert.equal(typePairs.length, 12);
 assert.equal(new Set(typePairs.map(pair => pair.id)).size, 12);
 assert.equal(new Set(typePairs.map(pair => pair.heading)).size, 12,
   "multiple options must not merely rename the same font");
 assert.ok(new Set(typePairs.map(pair => pair.body)).size >= 8,
   "the body copy must offer several distinct readable typefaces");
 for (const pair of typePairs) {
  assert.equal(typePair(pair.id), pair);
  assert.ok(pair.heading.trim() && pair.body.trim());
 }
});

test("every typography family is actually requested or bundled, not a silent browser fallback", () => {
 const css = file("src/features/storefront/shared/type.css");
 assert.match(css, /@import url\("https:\/\/fonts\.googleapis\.com\/css2\?/);
 assert.match(css, /&display=swap/);
 for (const family of new Set(typePairs.flatMap(pair => [pair.heading, pair.body]))) {
  const escaped = family.replaceAll(" ", "+");
  assert.ok(css.includes("family=" + escaped) || css.includes('font-family:"' + family + '"'),
   "missing font source for " + family);
 }
});

test("merchant cards and storefront reference the same live font selection", () => {
 const picker = file("src/components/merchant/storefront-type-picker.tsx");
 const storefront = file("src/features/storefront/storefront.tsx");
 const v2 = file("src/features/storefront/layouts/vitrine2/home.tsx");
 const css = file("src/ui/patterns/appearance.css");
 assert.match(picker, /style=\{\{fontFamily:pair\.heading\}\}/);
 assert.match(picker, /style=\{\{fontFamily:pair\.body\}\}/);
 assert.match(picker, /pt-editor-font-glyphs/);
 assert.match(css, /\.pt-editor-font-glyphs\s*\{/);
 assert.match(css, /\.pt-editor-font-sample\s*\{/);
 assert.match(storefront, /shared\/type\.css/);
 assert.match(v2, /typePair\(theme\.font\)/);
 assert.match(v2, /--v2-font-heading/);
 assert.match(v2, /--v2-font-body/);
});
