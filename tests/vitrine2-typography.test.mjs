import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Vitrine V2 uses selected font pairs for the entire homepage and preview",()=>{
 const home=read("src/features/storefront/layouts/vitrine2/home.tsx");
 const css=read("src/features/storefront/layouts/vitrine2/home.css");
 const entry=read("src/features/storefront/storefront.tsx");
 assert.match(entry,/import "\.\/shared\/type\.css";/);
 assert.match(home,/typePair\(theme\.font\)/);
 assert.match(home,/--v2-font-heading/);
 assert.match(home,/--v2-font-body/);
 assert.match(css,/font:\s*16px\/1\.45 var\(--v2-font-body/);
 assert.match(css,/800 30px\/36px var\(--v2-font-heading/);
 assert.doesNotMatch(css,/\b(?:\d+(?:px|cqw)\/\d+(?:px|cqw)?\s+)Arial/);
});
test("Store footer uses the same selected fonts, regardless of chosen layout",()=>{
 const footer=read("src/features/storefront/shared/store-footer.tsx");
 const css=read("src/features/storefront/shared/store-footer.css");
 assert.match(footer,/typePair\(theme\.font\)/);
 assert.match(css,/var\(--footer-body,Arial\)/);
 assert.match(css,/var\(--footer-heading,Arial\)/);
});
