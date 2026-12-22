import test from "node:test";
import assert from "node:assert/strict";
import {parseManifest} from "../src/lib/catalog-import/manifest.ts";
import {railMedia} from "../src/features/storefront/layouts/premium-masculino/rail-media.ts";

const pictures = ["bone-front.webp","bone-back.webp","black-front.webp","black-back.webp"];
const row = {
 name:"Blusa", price:129.90, cost:40, shipping:{weight_kg:.35,height_cm:5,width_cm:20,length_cm:30},
 images:pictures, rail_views:[
  {front:pictures[0],back:pictures[1],hanger:true},
  {front:pictures[2],back:pictures[3],hanger:true}
 ],
 variants:[
  {combination:{Cor:"Areia",Tamanho:"P"},stock:4,image:pictures[0]},
  {combination:{Cor:"Preto",Tamanho:"M"},stock:7,price:139.9,image:pictures[2]}
 ]
};
const parse = products => parseManifest({version:1,products,categories:[]});
test("importação de 50 peças preserva vistas, custo, medidas e variações",()=>{
 const batch=parse(Array.from({length:50},(_,i)=>({...row,name:"Blusa "+i})));
 assert.equal(batch.products.length,50);
 const p=batch.products[0];
 assert.deepEqual(p.rail_views,row.rail_views);
 assert.equal(p.cost_cents,4000);
 assert.deepEqual(p.shipping,row.shipping);
 assert.equal(p.price_cents,12990);
 assert.equal(p.variants[1].price_cents,13990);
 assert.equal(p.variants[1].stock,7);
});
test("arara reconhece as vistas de URL real de cada cor, sem confundir o verso",()=>{
 const urls=pictures.map((_,i)=>"/api/media?key=imagem-"+i);
 const product={id:"product",name:"Blusa",description:"",photos:urls,variants:[],
  rail_views:[{front:urls[0],back:urls[1],hanger:true},{front:urls[2],back:urls[3],hanger:true}]};
 const media=railMedia(product,urls[2]);
 assert.equal(media.front,urls[2]);
 assert.equal(media.back,urls[3]);
 assert.equal(media.angleMedia,true);
 assert.equal(media.side,null);
 assert.equal(railMedia({...product,photos:[urls[3],urls[2],urls[0],urls[1]]}).front,urls[2]);
 assert.equal(railMedia(product,urls[3]).front,urls[2]);
 assert.equal(railMedia({...product,photos:[urls[0],urls[2],urls[3]]},urls[0]).back,null);
});

import {resolveRailViews,validRailViews} from "../src/lib/rail-view-metadata.ts";
import {appendVariants} from "../src/features/storefront/shared/multi-variant.ts";
import {variantUnitPrice} from "../src/features/storefront/shared/display-price.ts";
import {readBackup} from "../src/lib/catalog-import/archive.ts";
import {strToU8,zipSync} from "fflate";
test("ZIP com 50 peças usa fotos únicas, preserva o mapa ao promover e respeita estoque e preço canônicos",async()=>{
 const products=Array.from({length:50},(_,i)=>{
  const prefix="produto-"+i+"/";
  const names=pictures.map(name=>prefix+name);
  return {...row,name:"Blusa "+i,images:names,rail_views:row.rail_views.map(v=>({...v,front:prefix+v.front,back:prefix+v.back})),
   variants:row.variants.map(v=>({...v,image:prefix+v.image}))};
 });
 const files=Object.fromEntries(products.flatMap(p=>p.images.map(path=>[path,strToU8("RIFF0000WEBP")])));
 const backup=await readBackup(new File([zipSync({"catalogo.json":strToU8(JSON.stringify({version:1,products})),...files})],"premium.zip"));
 assert.equal(backup.products.length,50);
 assert.equal(backup.photos.size,200);
 const p=backup.products[0],urls=new Map(p.photos.map((name,i)=>[name,"/api/media?key=fake-"+i]));
 const live={...p,id:"product-0",photos:p.photos.map(name=>urls.get(name)),rail_views:resolveRailViews(p.rail_views,urls),
  variants:p.variants.map((v,i)=>({...v,id:"variant-"+i,photo:urls.get(v.photo)}))};
 const chosen=live.variants[1];
 assert.equal(railMedia(live,chosen.photo).back,urls.get(p.rail_views[1].back));
 assert.equal(variantUnitPrice(live,chosen),13990);
 assert.deepEqual(appendVariants([live],{}, {[chosen.id]:2}),{ok:true,cart:{[chosen.id]:2}});
 assert.equal(appendVariants([live],{[chosen.id]:6},{[chosen.id]:2}).ok,false);
 assert.equal(appendVariants([live],{},{"other-store-variant":1}).ok,false);
 assert.throws(()=>resolveRailViews(p.rail_views,new Map()),/não foi enviada/);
});
test("metadados de ângulo não aceitam foto de outro produto, repetição ou costas inventadas",()=>{
 for(const rail_views of [
  [{front:pictures[0],back:"fora.webp",hanger:true}],
  [{front:pictures[0],back:pictures[0],hanger:true}],
  [{front:pictures[0],back:pictures[1],hanger:true},{front:pictures[2],back:pictures[1],hanger:true}],
  [{front:pictures[0],back:pictures[1],hanger:"sim"}],
  [{front:pictures[0],back:pictures[1],side:"",hanger:false}],
 ]) assert.throws(()=>parse([{...row,rail_views}]),/Confira frente/);
 assert.equal(validRailViews(row.rail_views,pictures),true);
 assert.throws(()=>parse([{...row,shipping:{weight_kg:.35}}]),/Informe peso/);
 assert.throws(()=>parse([{...row,cost:-2}]),/Custo/);
 const legacy=parse([{name:"Legado",price:10,stock:3,images:pictures}]).products[0];
 assert.equal(legacy.rail_views,undefined);
 assert.equal(legacy.shipping,undefined);
 assert.equal(legacy.cost_cents,undefined);
 assert.equal(railMedia({...legacy,id:"legacy"}).angleMedia,false);
});

test("cada cor usa sua própria frente em todas as combinações",()=>{
 for(const bad of [
  [{...row.variants[0],image:undefined},row.variants[1]],
  [row.variants[0],{...row.variants[1],image:pictures[0]}],
  [...row.variants,{combination:{Cor:"Preto",Tamanho:"G"},stock:1,image:pictures[3]}],
 ]) assert.throws(()=>parse([{...row,variants:bad}]),/cada cor/);
 assert.equal(parse([{...row,variants:[...row.variants,{combination:{Cor:"Preto",Tamanho:"G"},stock:1,image:pictures[2]}]}]).products[0].variants.length,3);
});
