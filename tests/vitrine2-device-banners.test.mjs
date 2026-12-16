import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getVitrine2Banners, getVitrine2SectionBanners, getBanners } from "../src/features/storefront/config/banners.ts";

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
 assert.match(home,/getVitrine2SectionBanners\(theme,section,"desktop"\)/);
 assert.match(home,/getVitrine2SectionBanners\(theme,section,"mobile"\)/);
 assert.match(home,/responsiveBanner\("hero"\)/);
 assert.match(home,/responsiveBanner\("middle"\)/);
 assert.match(home,/responsiveBanner\("bottom"\)/);
 assert.match(css,/\.v2-device-banner-mobile\{display:none\}/);
 assert.match(css,/@container \(max-width:850px\)/);
 assert.match(css,/\.v2-device-banner-desktop\{display:none\}/);
 assert.match(appearance,/theme\.layoutId==="vitrine2"/);
 assert.match(appearance,/<BannerManager /);
 assert.match(appearance,/Vitrine2SectionsEditor/);
 const editor=read("src/components/merchant/vitrine2-sections-editor.tsx");
 assert.match(editor,/id="edit-v2-sections"/);
 assert.match(appearance,/choose\("structure"\).*Editar banners da Vitrine V2/);
 assert.match(schema,/desktopBanners: z\.array/);
 assert.match(schema,/mobileBanners: z\.array/);
});

test("Vitrine V2 per-section fields override old banners without leaking between devices",()=>{
 const shop={
  banners:["https://cdn.example/legacy-desktop.webp"],
  settingsByLayout:{vitrine2:{
    desktopBanners:["https://cdn.example/old-top.webp","https://cdn.example/old-mid.webp","https://cdn.example/old-bottom.webp"],
    mobileBanners:["https://cdn.example/old-mobile.webp"],
  }},
 };
 assert.deepEqual(getVitrine2SectionBanners(shop,"hero","desktop"),["https://cdn.example/old-top.webp"]);
 assert.deepEqual(getVitrine2SectionBanners(shop,"middle","desktop"),["https://cdn.example/old-mid.webp"]);
 assert.deepEqual(getVitrine2SectionBanners(shop,"bottom","desktop"),["https://cdn.example/old-bottom.webp"]);
 assert.deepEqual(getVitrine2SectionBanners(shop,"middle","mobile"),[]);
 shop.settingsByLayout.vitrine2.heroDesktop="https://cdn.example/new-hero.webp";
 shop.settingsByLayout.vitrine2.middleMobile="https://cdn.example/new-mid-mobile.webp";
 shop.settingsByLayout.vitrine2.bottomDesktop="";
 assert.deepEqual(getVitrine2SectionBanners(shop,"hero","desktop"),["https://cdn.example/new-hero.webp"]);
 assert.deepEqual(getVitrine2SectionBanners(shop,"hero","mobile"),["https://cdn.example/old-mobile.webp"]);
 assert.deepEqual(getVitrine2SectionBanners(shop,"middle","mobile"),["https://cdn.example/new-mid-mobile.webp"]);
 assert.deepEqual(getVitrine2SectionBanners(shop,"bottom","desktop"),[],"explicitly cleared slot stays empty");
});
