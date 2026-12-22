import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {legacyLayoutIds,premiumLayoutIds,getThemeId,themeNames} from "../src/features/storefront/config/defaults.ts";
import {railStep,railImpulse,swingFrames} from "../src/features/storefront/layouts/premium-masculino/rail-physics.ts";
test("Premium is opt-in; legacy identities and default are unchanged",()=>{
 assert.deepEqual(legacyLayoutIds,["colecoes","classico","vitrine2"]);
 assert.deepEqual(premiumLayoutIds,["premium-masculino"]);
 for(const id of [...legacyLayoutIds,...premiumLayoutIds]) assert.equal(getThemeId(id),id);
 assert.equal(getThemeId(undefined),"classico");
 assert.equal(getThemeId("unknown"),"classico");
 assert.equal(themeNames["premium-masculino"],"Moda masculina");
});
test("MIT rail gesture thresholds support both directions and bound the impulse",()=>{
 assert.equal(railStep(0,0),0);
 assert.equal(railStep(35,0.2),0);
 assert.equal(railStep(-41,0),1);
 assert.equal(railStep(41,0),-1);
 assert.equal(railStep(-20,-0.5),1);
 assert.equal(railImpulse(100),-30);
 assert.equal(railImpulse(-100),30);
 const frames=swingFrames(1.2);
 assert.equal(frames[0],0);assert.equal(frames.at(-1),0);assert.ok(frames.every(x=>Math.abs(x)<=12));assert.ok(frames.some(x=>x!==0));
});
test("Premium presentation is isolated and SQL allowlists do not rewrite stores",()=>{
 const read=p=>readFileSync(p,"utf8");
 const base="src/features/storefront/layouts/premium-masculino/";
 assert.match(read(base+"storefront.css"),/@scope \(\[data-layout-boundary="premium-masculino"\]\)/);
 assert.match(read(base+"bag.css"),/@scope \(\[data-layout-bag="premium-masculino"\]\)/);
 const migration=read("supabase/migrations/20261222100000_premium_menswear_layout.sql");
 assert.match(migration,/normalize_storefront_theme/);
 assert.match(migration,/public_media_reference_allowed_indexed/);
 assert.doesNotMatch(migration,/UPDATE\s+public\.stores/i);
});

import {premiumMenswearDemo} from "../src/features/storefront/demo/premium-menswear.ts";
test("Premium demo has six actually existing, unique product images and selectable in-stock sizes",()=>{
 const demo=premiumMenswearDemo();
 assert.equal(demo.id,"demo");
 assert.equal(demo.slug,"~premium-masculino");
 assert.equal(demo.products.length,6);
 assert.equal(new Set(demo.products.map(p=>p.photos[0])).size,6);
 for(const p of demo.products){
  assert(p.price_cents>0);
  assert(p.variants.length===4&&p.variants.every(v=>v.stock>0));
  const image=readFileSync("public"+p.photos[0]);
  assert.equal(image.subarray(0,4).toString(),"RIFF");
  assert.equal(image.subarray(8,12).toString(),"WEBP");
 }
});
