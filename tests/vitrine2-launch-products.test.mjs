import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {launchProducts} from "../src/features/storefront/layouts/vitrine2/launch-products.ts";

function product(n, featured_launch = false) {
 return {id:String(n),name:"Produto "+n,featured_launch,variants:[],photos:[],description:""};
}

test("Vitrine V2 displays only explicitly marked launch products, preserving incoming order",()=>{
 const products=[product(1),product(2,true),product(3),product(4,true)];
 assert.deepEqual(launchProducts(products).map(p=>p.id),["2","4"]);
 assert.deepEqual(products.map(p=>p.id),["1","2","3","4"],"Input catalog remains intact");
 assert.deepEqual(launchProducts([product(1),product(2)]),[],"An empty selection never populates with unrelated products");
});

test("Vitrine V2 limits launches to 16 products while keeping all in the catalog",()=>{
 const products=Array.from({length:25},(_,n)=>product(n,true));
 assert.equal(launchProducts(products).length,16);
 assert.equal(products.length,25);
});

test("The independent demo V2 continues displaying sample products",()=>{
 assert.deepEqual(launchProducts([product(1),product(2)],true).map(p=>p.id),["1","2"]);
});

test("Product editor uses the atomic RPC and both catalog readers include launch selection",()=>{
 const editor=readFileSync("src/components/merchant/product-form.tsx","utf8");
 const loader=readFileSync("src/components/merchant/load-products.ts","utf8");
 const migration=readFileSync("supabase/migrations/20261213152933_vitrine2_launch_products.sql","utf8");
 const storefront=readFileSync("src/features/storefront/layouts/vitrine2/home.tsx","utf8");
 assert.match(editor,/Exibir em Lançamentos \(Vitrine V2\)/);
 assert.match(editor,/save_catalog_product_with_launch/);
 assert.match(editor,/featured_launch:draft\.featuredLaunch/);
 assert.match(editor,/measures:shippingMeasures/);
 assert.match(loader,/photos,visible,featured_launch,archived_at/);
 assert.match(migration,/ADD COLUMN featured_launch boolean NOT NULL DEFAULT false/);
 assert.match(migration,/PERFORM public\.save_catalog_product_with_shipping/);
 assert.match(migration,/UPDATE public\.products p SET featured_launch=/);
 assert.match(migration,/'featured_launch',p\.featured_launch/);
 assert.match(storefront,/launchProducts\(catalog\.launchProducts \?\? products,demo\)/);
});
