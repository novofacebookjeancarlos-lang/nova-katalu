import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const first=read("supabase/migrations/20261212214626_public_catalog_rights_once.sql");
const last=read("supabase/migrations/20261212214704_public_catalog_theme_once.sql");

test("The catalog first reduces rights evaluation to one call per shop request",()=>{
 assert.match(first,/LANGUAGE plpgsql/);
 assert.match(first,/SELECT commercial_private\.rights\(s\.id\) INTO v_rights/);
 assert.match(first,/IF v_rights IS NULL OR \(v_rights->>'allowed'\)::boolean IS DISTINCT FROM TRUE/);
 assert.match(first,/cross join lateral \(select v_rights state\) rights/);
 assert.doesNotMatch(first,/cross join lateral \(select commercial_private\.rights\(s\.id\) state\)/);
});
test("The catalog computes normalized theme and price visibility once, keeping the response schema",()=>{
 assert.match(last,/LANGUAGE plpgsql/);
 assert.match(last,/SELECT commercial_private\.rights\(s\.id\) INTO v_rights/);
 assert.match(last,/SELECT public\.normalize_storefront_theme\(s\.published,s\.sales_mode\)/);
 assert.match(last,/v_show_price := v_theme#>'\{settings,showPrice\}' = 'true'::jsonb/);
 assert.match(last,/cross join lateral \(select v_theme as theme\) cfg/);
 assert.match(last,/cross join lateral \(select v_show_price as show_price\) flags/);
 assert.doesNotMatch(last,/cross join lateral \(select public\.normalize_storefront_theme/);
 for(const field of ["'id'","'slug'","'sales_mode'","'theme'","'categoryPhotos'","'products'","'variants'","'stock'"]){
   assert.ok(last.includes(field),field);
 }
 assert.match(last,/public\.shop_available\(s\.id\)/);
 assert.match(last,/\(rights\.state->>'allowed'\)::boolean is true/);
 assert.match(last,/commercial_private\.public_product_photo_urls/);
 assert.match(last,/flags\.show_price/);
});
