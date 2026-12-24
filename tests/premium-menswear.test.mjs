import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {legacyLayoutIds,premiumLayoutIds,getThemeId,themeNames} from "../src/features/storefront/config/defaults.ts";
import {railStep,railImpulse,swingFrames} from "../src/features/storefront/layouts/premium-masculino/rail-physics.ts";
test("Premium is opt-in; legacy identities and default are unchanged",()=>{
 assert.deepEqual(legacyLayoutIds,["colecoes","classico","vitrine2"]);
 assert.deepEqual(premiumLayoutIds,["premium-masculino","premium-showroom","premium-cosmeticos","premium-perfumaria"]);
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
test("Premium demo has nine original products with unique images and selectable in-stock sizes",()=>{
 const demo=premiumMenswearDemo();
 assert.equal(demo.id,"demo");
 assert.equal(demo.slug,"~premium-masculino");
 assert.equal(demo.products.length,9);
 assert.equal(new Set(demo.products.map(p=>p.photos[0])).size,9);
 for(const p of demo.products){
  assert(p.price_cents>0);
  assert(p.variants.length===(p.id==="premium-demo-0"||p.id==="premium-demo-7"?8:4)&&p.variants.every(v=>v.stock>0));
  assert(p.variants.every(v=>v.attributes.Cor&&v.attributes.Tamanho&&p.photos.includes(v.photo)));
  const image=readFileSync("public"+p.photos[0]);
  assert.equal(image.subarray(0,4).toString(),"RIFF");
  assert.equal(image.subarray(8,12).toString(),"WEBP");
 }
});

import {advanceRail,emptySim,footprint,measureRail,railTargets,REST} from "../src/features/storefront/layouts/premium-masculino/rail-simulation.ts";
test("Original continuous rail simulation fits desktop, centres mobile and settles without NaN",()=>{
 for(const width of [360,390,768,1440,1920]){
  const count=6,size=measureRail(width,count,470),s=emptySim();
  const initial=railTargets(count,size.h,width,size.carousel,2);
  const target=railTargets(count,size.h,width,size.carousel,3);
  assert.equal(size.carousel,width===360||width===390);
  if(size.carousel)assert.equal(target[3],width/2);
  for(let i=0;i<count;i++){s.x[i]=initial[i];s.tx[i]=target[i];s.turn[i]=i===2?0:REST;s.tturn[i]=i===3?0:REST;s.vx[i]=s.vturn[i]=s.swing[i]=s.vswing[i]=s.tag[i]=s.vtag[i]=0;}
  s.vswing[2]=44;
  let maxSwing=0;
  for(let frame=1;frame<=600;frame++){advanceRail(s,frame*1000/60,count,size);maxSwing=Math.max(maxSwing,...s.swing.map(Math.abs));}
  assert.ok(maxSwing>0&&maxSwing<=12);
  assert.ok(s.x.every(Number.isFinite));
  assert.ok(Math.abs(s.turn[3])<.05);
  assert.ok(s.x.every((x,i)=>i===0||x>s.x[i-1]));
  assert.ok(footprint(size.h,REST)<footprint(size.h,0));
 }
});
test("Rail physics converges at constrained edges for all supported sizes and featured counts",()=>{
 for(const count of [1,2,6,12])for(const width of [360,390,640,768,1024,1440,1920])for(let selected=0;selected<count;selected++){
  const size=measureRail(width,count,470),s=emptySim();
  s.x=railTargets(count,size.h,width,size.carousel,selected);
  s.tx=[...s.x];
  for(let i=0;i<count;i++){s.vx[i]=s.vturn[i]=s.swing[i]=s.tag[i]=s.vtag[i]=0;s.turn[i]=s.tturn[i]=i===selected?0:REST;s.vswing[i]=46-i*2.5;}
  let busy=true;
  for(let frame=1;frame<=720&&busy;frame++)busy=advanceRail(s,frame*1000/60,count,size);
  assert.equal(busy,false,`count=${count},width=${width},selected=${selected}`);
 }
});


import {railMedia,railProfile} from "../src/features/storefront/layouts/premium-masculino/rail-media.ts";
test("Nine original demo garments have distinct front, side and back WebP cutouts",()=>{
 const all=new Set();
 for(const product of premiumMenswearDemo().products){
  const media=railMedia(product);
  assert.equal(media.angleMedia,true);
  assert.deepEqual(media.views.map(v=>v.label),["Frente","Lateral","Costas"]);
  assert.equal(media.side,product.photos[1]);
  for(const view of media.views){
   const img=readFileSync("public"+view.src);
   assert.equal(img.subarray(8,12).toString(),"WEBP");
   assert(img.length>10000);
   assert(!all.has(view.src));
   all.add(view.src);
  }
 }
 assert.equal(all.size,27);
});
test("An unclassified merchant gallery is not misrepresented as front, lateral or back",()=>{
 const fake={...premiumMenswearDemo().products[0],variants:[],photos:["/red.webp","/blue.webp","/detail.webp"]};
 const media=railMedia(fake);
 assert.equal(media.angleMedia,false);
 assert.equal(media.side,null);
 assert.deepEqual(media.views.map(v=>v.label),["Foto principal","Foto 2","Foto 3"]);
 assert.equal(railMedia({...fake,photos:["/red.webp"]}).views.length,1);
 assert.equal(railProfile(0,REST),0);
 assert.equal(railProfile(REST,REST),1);
 assert(railProfile(REST/2,REST)>.45&&railProfile(REST/2,REST)<.55);
});

test("Owner-supplied STILLFORM media bytes are preserved",()=>{
 const manifest=JSON.parse(readFileSync("src/features/storefront/layouts/premium-masculino/stillform/asset-checksums.json","utf8"));
 assert.equal(Object.keys(manifest).length,45);
 for(const [path,hash] of Object.entries(manifest))assert.equal(createHash("sha256").update(readFileSync("public"+path)).digest("hex"),hash,path);
});
test("The original STILLFORM rail, lift and scroll are the runtime implementation",()=>{
 const base="src/features/storefront/layouts/premium-masculino/";
 const rail=readFileSync(base+"rail.tsx","utf8"),vendor=readFileSync(base+"stillform/product-rail-gallery.tsx","utf8");
 assert.match(rail,/import \{ClothingRailHero/);
 assert.doesNotMatch(rail,/from "\.\/use-rail"/);
 assert.match(vendor,/const REST = -70/);
 assert.match(vendor,/duration: 680, easing: "cubic-bezier\(\.22,\.85,\.3,1\)"/);
 assert.match(vendor,/duration: 560/);
 assert.match(vendor,/img\.decode\(\)/);
 assert.match(vendor,/rotateY\(\$\{a\.value/);
 assert.match(readFileSync(base+"stillform/reveal.tsx","utf8"),/IntersectionObserver/);
});

test("Norte Estúdio uses actual paired colorway photographs, not synthetic recoloring",()=>{
 const demo=premiumMenswearDemo(),tee=demo.products[0];
 assert.equal(demo.theme.name,"Norte Estúdio");
 assert.deepEqual([...new Set(tee.variants.map(v=>v.attributes.Cor))],["Off-white","Preto"]);
 const black=tee.variants.find(v=>v.attributes.Cor==="Preto");
 const media=railMedia(tee,black.photo);
 assert(media.front.endsWith("black-front.webp"));
 assert(media.back.endsWith("black-back.webp"));
 assert(media.side.endsWith("black-side.webp"));
 for(const product of demo.products.filter(p=>p.id!=="premium-demo-0"&&p.id!=="premium-demo-7"))assert.equal(new Set(product.variants.map(v=>v.attributes.Cor)).size,1);
});
test("Lift and direct product route use the same canonical purchase panel",()=>{
 const base="src/features/storefront/layouts/premium-masculino/";
 const rail=readFileSync(base+"rail.tsx","utf8"),detail=readFileSync(base+"detail.tsx","utf8");
 assert.match(rail,/<PurchasePanel/);
 assert.match(detail,/<StandaloneGarmentDetail/);
 assert.match(detail,/useProductDetailState/);
 assert.match(detail,/onAddMany\(\{\[state.variant.id\]:state.quantity\}\)/);
 assert.doesNotMatch(rail,/Ver detalhes e tamanhos/);
});
