import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read = file => readFileSync(new URL("../"+file,import.meta.url),"utf8");

test("R2 public access checks only the selected published layout and keeps commercial gates",()=>{
 const sql=read("supabase/migrations/20261212210357_published_layout_media_references.sql");
 assert.match(sql,/CREATE OR REPLACE FUNCTION public\.public_media_reference_allowed/);
 assert.match(sql,/SECURITY DEFINER/);
 assert.match(sql,/public\.shop_available\(s\.id\)/);
 assert.match(sql,/rights\.state->>'allowed'/);
 assert.match(sql,/s\.published->>'layoutId'='vitrine2'/);
 assert.match(sql,/settingsByLayout,vitrine2,desktopBanners/);
 assert.match(sql,/settingsByLayout,vitrine2,mobileBanners/);
 assert.match(sql,/s\.published->>'layoutId'='classico'/);
 assert.match(sql,/settingsByLayout,classico,middleBanner/);
 assert.match(sql,/settingsByLayout,classico,bottomBanner/);
 assert.doesNotMatch(sql,/s\.draft#/);
 assert.match(sql,/public_product_photo_urls/);
});

test("Vitrine V2 logo supports authenticated owner preview and published public images",()=>{
 const v2=read("src/features/storefront/layouts/vitrine2/home.tsx");
 const image=read("src/features/storefront/shared/media-state.ts");
 assert.match(v2,/ResilientImage sources=\{\[theme\.logo\]\}/);
 assert.doesNotMatch(v2,/<img src=\{theme\.logo\}/);
 assert.match(image,/usePrivatePreviewState/);
});

test("Shop refreshes public theme on return without background polling",()=>{
 const page=read("src/routes/loja.$slug.tsx");
 assert.match(page,/router\.invalidate\(\)/);
 assert.match(page,/visibilitychange/);
 assert.match(page,/Date\.now\(\) - lastRefresh < 5_000/);
 assert.doesNotMatch(page,/setInterval\([^;]*invalidate/);
});

test("Appearance explains the image upload and publish are separate operations",()=>{
 const view=read("src/components/merchant/appearance.tsx");
 assert.match(view,/Salvar e publicar imagens/);
 assert.match(view,/Envio não significa publicação/);
 assert.match(view,/onUploadChange/);
 assert.match(view,/Salve o rascunho ou publique para atualizar a loja pública/);
});
