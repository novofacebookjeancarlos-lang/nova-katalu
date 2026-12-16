import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Selecting Vitrine V2 exposes its full editable page through the structure group",()=>{
 const appearance=read("src/components/merchant/appearance.tsx");
 const editor=read("src/components/merchant/vitrine2-sections-editor.tsx");
 assert.match(appearance,/theme\.layoutId==="vitrine2"\s*&&\s*<Vitrine2SectionsEditor/);
 assert.match(editor,/id="edit-v2-sections"/);
 assert.match(appearance,/panel\("structure",/);
 assert.match(appearance,/choose\("structure"\).*Editar banners da Vitrine V2/);
 assert.match(editor,/Salvar e publicar Vitrine V2/);
 assert.match(editor,/hero/);
 assert.match(editor,/middle/);
 assert.match(editor,/bottom/);
 assert.match(editor,/onCoverChanged/);
 assert.match(editor,/from\("categories"\)\.update\(\{photo\}\)/);
 assert.match(editor,/eq\("store_id",catalog\.id\)/);
});

test("Desktop/mobile hero/middle/bottom slots are independent with explicit empty state",()=>{
 const fields=read("src/features/storefront/config/layout-settings.ts");
 const parser=read("src/features/storefront/config/schema.ts");
 const helper=read("src/features/storefront/config/banners.ts");
 for(const key of ["heroDesktop","heroMobile","middleDesktop","middleMobile","bottomDesktop","bottomMobile"]){
   assert.match(fields,new RegExp(key+"\\?: string"));
   assert.match(parser,new RegExp(key+": z\\.union"));
 }
 assert.match(helper,/if \(explicit !== undefined\) return explicit \? \[explicit\] : \[\]/);
 assert.match(helper,/const older = getVitrine2Banners\(theme,device\)/);
 assert.match(helper,/older\.slice\(2\)/);
});

test("Public V2 page uses configured section content and independently renders each banner",()=>{
 const home=read("src/features/storefront/layouts/vitrine2/home.tsx");
 for(const key of ["launchTitle","launchSubtitle","categoryTitle","collectionTitle","collectionLinkLabel","showCollectionTiles","showCategoryRows","showShippingBlock","showFaqBlock"])assert.ok(home.includes("v2?."+key),key);
 for(const key of ['"hero"','"middle"','"bottom"']) assert.match(home,new RegExp('responsiveBanner\\('+key+'\\)'));
 assert.match(home,/getVitrine2SectionBanners\(theme,section,"desktop"\)/);
 assert.match(home,/getVitrine2SectionBanners\(theme,section,"mobile"\)/);
});

test("PG17 stores all V2 fields and keeps old layouts, media auth uses only published V2 slots",()=>{
 const sql=read("supabase/migrations/20261212211959_vitrine2_page_sections.sql");
 for(const key of ["heroDesktop","heroMobile","middleDesktop","middleMobile","bottomDesktop","bottomMobile","launchTitle","launchSubtitle","categoryTitle","collectionTitle","showCategoryRows","showFaqBlock"])assert.ok(sql.includes("'"+key+"'"),key);
 assert.match(sql,/V2_PAGE_SECTION_SETTINGS_NOT_PERSISTED/);
 assert.match(sql,/CLASSIC_LAYOUT_CORRUPTED/);
 assert.match(sql,/V2_INVALID_SETTINGS_ACCEPTED/);
 assert.match(sql,/public\.public_media_reference_allowed/);
 assert.match(sql,/s\.published#>>'\{settingsByLayout,vitrine2,heroDesktop\}'/);
 assert.match(sql,/s\.published#>>'\{settingsByLayout,vitrine2,bottomMobile\}'/);
 assert.match(sql,/rights\.state->>'allowed'/);
 assert.match(sql,/public\.shop_available\(s\.id\)/);
 assert.doesNotMatch(sql,/SELECT s\.draft#/);
});
