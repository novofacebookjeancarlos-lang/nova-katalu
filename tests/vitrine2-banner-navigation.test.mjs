import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = file => readFileSync(new URL("../"+file, import.meta.url),"utf8");

test("Vitrine V2 hides overflowing categories and exposes the same actions through an accessible menu",()=>{
 const page = read("src/features/storefront/layouts/vitrine2/home.tsx");
 const css = read("src/features/storefront/layouts/vitrine2/home.css");
 assert.match(page,/aria-label="Menu"/);
 assert.match(page,/aria-expanded=\{panel === "menu"\}/);
 assert.match(page,/aria-label="Categorias e navegação"/);
 assert.match(page,/data-open=\{panel === "menu"\}/);
 assert.match(page,/groups\.map\(\(name\) => \(/);
 assert.match(css,/\.v2-header \.v2-menu \{\s*display: flex;/);
 assert.match(css,/\.v2-header nav \{\s*display: none;/);
 assert.match(css,/\.v2-header nav\[data-open="true"\] \{\s*display: flex;/);
 assert.doesNotMatch(page,/className="v2-tabs"/);
 assert.doesNotMatch(css,/\.v2-tabs/);
 assert.match(css,/\.v2-sizes \{\s*display: flex;\s*flex-wrap: wrap;/);
});

test("Vitrine V2 renders desktop/mobile hero banners independently at their native aspect ratios",()=>{
 const page=read("src/features/storefront/layouts/vitrine2/home.tsx");
 const css=read("src/features/storefront/layouts/vitrine2/home.css");
 const banners=read("src/features/storefront/config/banners.ts");
 assert.match(page,/getVitrine2SectionBanners\(theme,section,"desktop"\)/);
 assert.match(page,/getVitrine2SectionBanners\(theme,section,"mobile"\)/);
 assert.match(page,/responsiveBanner\("hero"\)/);
 assert.match(css,/\.v2-home \.v2-device-banner-desktop \.shop-banner-stage \{\s*aspect-ratio: 8 \/ 3;/);
 assert.match(css,/\.v2-home \.v2-device-banner-mobile \.shop-banner-stage \{\s*aspect-ratio: 4 \/ 5;/);
 assert.match(css,/\.v2-device-banner-desktop\{display:block\}/);
 assert.match(css,/@container \(max-width:850px\)\{\s*\.v2-device-banner-desktop\{display:none\}/);
 assert.match(banners,/const older = getVitrine2Banners\(theme,device\)/,"previously saved banners must still appear in the V2 hero");
});

test("Old Moda category navigation remains isolated and unchanged",()=>{
 const segment=read("src/features/storefront/layouts/segments/storefront.tsx");
 assert.match(segment,/className="seg-nav"/);
 assert.match(segment,/FashionCollections/);
});
