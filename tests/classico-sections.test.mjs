import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../"+path, import.meta.url), "utf8");

test("Classic storefront resolves category covers from the category or its own products",()=>{
 const page=read("src/features/storefront/layouts/classico/storefront.tsx");
 const style=read("src/features/storefront/layouts/classico/classico.css");
 assert.match(page,/categoryImageSources\(products, name, catalog\.categoryPhotos\?\.\[name\]\)/);
 assert.match(page,/className="virtual-department-cover"/);
 assert.match(style,/\.virtual-department-cover img/);
 assert.match(page,/Compre por departamento/);
 assert.match(page,/Compre na loja/);
 assert.match(page,/shelves\.map/);
});
test("Classic appearance exposes editable category images, section names and banners",()=>{
 const editor=read("src/components/merchant/classico-sections-editor.tsx");
 const appearance=read("src/components/merchant/appearance.tsx");
 const settings=read("src/components/merchant/settings.tsx");
 const classic=read("src/features/storefront/layouts/classico/storefront.tsx");
 assert.match(editor,/rpc\("commercial_category_cover_mutation",\{shop:catalog\.id,category_id:category\.id,photo_url:photo\}\)/);
 assert.doesNotMatch(editor,/from\("categories"\)\.update/);
 assert.match(editor,/data!==category\.id/);
 assert.match(editor,/mobileBanners/);
 assert.match(editor,/departmentTitle/);
 assert.match(editor,/productsTitle/);
 assert.match(editor,/middleBanner/);
 assert.match(editor,/bottomBanner/);
 assert.match(appearance,/theme\.layoutId==="classico" && <ClassicoSectionsEditor/);
 assert.match(settings,/categories=\{categories\}/);
 assert.match(classic,/classico\?\.middleBanner/);
 assert.match(classic,/classico\?\.bottomBanner/);
});
test("Classic section storage remains isolated; Vitrine V2 keeps independent device banners",()=>{
 const sql=read("supabase/migrations/20261212204644_classico_editable_sections.sql");
 const layout=read("src/features/storefront/config/layout-settings.ts");
 const banner=read("src/features/storefront/config/banners.ts");
 assert.match(sql,/departmentTitle'.*when id='classico'/);
 assert.match(sql,/middleBanner'.*when id='classico'/);
 assert.match(sql,/desktopBanners'.*when id='vitrine2'/);
 assert.match(sql,/mobileBanners'.*when id='vitrine2'/);
 assert.match(layout,/departmentTitle\?: string/);
 assert.match(banner,/device==="mobile"/);
});

test("Classic mobile art and category cover respect the canonical write boundary",()=>{
 const sql=read("supabase/migrations/20261215115000_classico_mobile_banner_and_category_cover.sql");
 assert.match(sql,/id in \('vitrine2','classico'\).*mobileBanners/);
 assert.match(sql,/commercial_private\.owner_verified\(shop,auth\.uid\(\)\)/);
 assert.match(sql,/commercial_operational_access\(shop,'catalog\.category\.write'\)/);
 assert.match(sql,/WHERE id=category_id AND store_id=shop/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.commercial_category_cover_mutation\(uuid,uuid,text\) TO authenticated/);
 assert.doesNotMatch(sql,/GRANT UPDATE ON (TABLE )?public\.categories/i);
});
