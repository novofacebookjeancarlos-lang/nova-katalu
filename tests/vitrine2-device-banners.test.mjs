import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getVitrine2Banners, getBanners } from "../src/features/storefront/config/banners.ts";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("Vitrine V2 never shares banners across desktop/mobile",()=>{
 const theme={banner:"https://cdn.example/legacy.webp",banners:["https://cdn.example/shared.webp"]};
 assert.deepEqual(getVitrine2Banners(theme,"desktop"),["https://cdn.example/shared.webp"]);
 assert.deepEqual(getVitrine2Banners(theme,"mobile"),[],"legacy banner must never appear on phone");
 const custom={...theme,settingsByLayout:{vitrine2:{
  desktopBanners:["https://cdn.example/computer.webp"],mobileBanners:[]
 }}};
 assert.deepEqual(getVitrine2Banners(custom,"desktop"),["https://cdn.example/computer.webp"]);
 assert.deepEqual(getVitrine2Banners(custom,"mobile"),[]);
 custom.settingsByLayout.vitrine2.desktopBanners=[];
 custom.settingsByLayout.vitrine2.mobileBanners=["https://cdn.example/mobile.webp"];
 assert.deepEqual(getVitrine2Banners(custom,"desktop"),[],"explicit empty desktop must not fall back to shared");
 assert.deepEqual(getVitrine2Banners(custom,"mobile"),["https://cdn.example/mobile.webp"]);
 assert.deepEqual(getBanners(theme),["https://cdn.example/shared.webp"],"other layouts retain common banners");
});

test("Vitrine V2 renders independent media for every banner slot",()=>{
 const home=read("src/features/storefront/layouts/vitrine2/home.tsx");
 const css=read("src/features/storefront/layouts/vitrine2/home.css");
 const appearance=read("src/components/merchant/appearance.tsx");
 const schema=read("src/features/storefront/config/schema.ts");
 assert.match(home,/getVitrine2Banners\(theme,"desktop"\)/);
 assert.match(home,/getVitrine2Banners\(theme,"mobile"\)/);
 assert.match(home,/responsiveBanner\(0\)/);
 assert.match(home,/responsiveBanner\(1\)/);
 assert.match(css,/\.v2-device-banner-mobile\{display:none\}/);
 assert.match(css,/@container \(max-width:850px\)/);
 assert.match(css,/\.v2-device-banner-desktop\{display:none\}/);
 assert.match(appearance,/theme\.layoutId==="vitrine2"/);
 assert.match(appearance,/<BannerManager /);
 assert.match(appearance,/Vitrine2BannerManager/);
 assert.match(schema,/desktopBanners: z\.array/);
 assert.match(schema,/mobileBanners: z\.array/);
});
