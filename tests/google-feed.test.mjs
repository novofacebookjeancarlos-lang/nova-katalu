import {test} from "node:test";
import assert from "node:assert/strict";
import {googleFeed,feedImageKey,validGtin,selectedFeedVariant} from "../src/features/google-feed/feed-format.ts";
import {imageDimensions} from "../src/features/google-feed/image-dimensions.ts";
import {mayReplaceManifest} from "../src/features/google-feed/manifest-policy.ts";
const shop="20000000-0000-4000-8000-000000000001",p="30000000-0000-4000-8000-000000000001",v="30000000-0000-4000-8000-000000000002",v2="30000000-0000-4000-8000-000000000003";
const key="vitrina-media/"+shop+"/product/"+p+".png",photo="https://kataluu.com.br/api/media?key="+encodeURIComponent(key);
const meta={brand:"Marca & Co",gtin:"7894900011517",mpn:null,identifier_exists:true,condition:"new",google_category:"1604",gender:"unisex",age_group:"adult"};
const source={slug:"loja-a",name:"Loja <A>",settings:{showPromotion:true},products:[{id:p,name:"Camiseta & azul",description:"<p>Algodão & conforto</p>",price_cents:12345,sale_price_cents:10000,photos:[photo],variants:[{id:v,label:"P",stock:1,price_cents:null,photo:null,attributes:{Cor:"Azul",Tamanho:"P"},meta},{id:v2,label:"M",stock:0,price_cents:13000,photo:null,attributes:{Cor:"Azul",Tamanho:"M"},meta:{...meta,gtin:null,mpn:"modelo-m"}}]}]};
test("Google XML/TSV: preço BRL, variante correta, estoque, caracteres e identificadores",()=>{
 assert.equal(validGtin(meta.gtin),true);assert.equal(validGtin("7894900011518"),false);
 const result=googleFeed(source,shop,"loja-a.kataluu.com.br",new Map([[key,{width:800,height:800}]]));
 assert.equal(result.count,2);assert.equal(result.issues.length,0);assert.match(result.xml,/<g:price>123\.45 BRL<\/g:price>/);assert.match(result.xml,/<g:sale_price>100\.00 BRL<\/g:sale_price>/);
 assert.match(result.xml,/<g:price>130\.00 BRL<\/g:price>/);assert.match(result.xml,/<g:availability>out_of_stock<\/g:availability>/);
 assert.ok(result.xml.includes("Marca &amp; Co"));assert.ok(result.xml.includes("?variant="+v2));assert.ok(result.xml.includes("Loja &lt;A&gt;"));assert.equal(result.tsv.split("\n").length,3);
 assert.equal(selectedFeedVariant("?variant="+v2,source.products[0].variants),v2);assert.equal(selectedFeedVariant("?variant=outra",source.products[0].variants),undefined);
});
test("bloqueia foto de outro tenant, dimensão insuficiente e identificador ausente",()=>{
 assert.equal(feedImageKey(photo,"20000000-0000-4000-8000-000000000002"),null);
 const result=googleFeed(source,shop,"loja-a.kataluu.com.br",new Map([[key,{width:480,height:600}]]));assert.equal(result.count,0);assert.equal(result.issues.length,2);
 const copy=structuredClone(source);copy.products[0].variants[0].meta=null;assert.equal(googleFeed(copy,shop,"loja-a.kataluu.com.br",new Map([[key,{width:800,height:800}]])).count,1);
});
test("dimensões PNG e WebP lidas do cabeçalho",()=>{
 const png=new Uint8Array(24);png.set([137,80,78,71],0);png.set(Buffer.from("IHDR"),12);const pv=new DataView(png.buffer);pv.setUint32(16,800);pv.setUint32(20,600);assert.deepEqual(imageDimensions(png),{width:800,height:600});
 const webp=new Uint8Array(30);webp.set(Buffer.from("RIFF"),0);webp.set(Buffer.from("WEBPVP8X"),8);webp[24]=255;webp[25]=2;webp[27]=255;webp[28]=1;assert.deepEqual(imageDimensions(webp),{width:768,height:512});
 assert.equal(imageDimensions(new Uint8Array([1,2,3])),null);
});
test("revisão antiga e publicação anterior à revogação não sobrescrevem manifesto",()=>{
 const base={revision:5,active:false,generatedAt:"2026-12-03T12:00:00Z",observedAt:"2026-12-03T12:10:00Z",validUntil:"2026-12-03T12:10:00Z",host:""};
 assert.equal(mayReplaceManifest(base,{...base,revision:4,active:true,observedAt:"2026-12-03T12:20:00Z"}),false);
 assert.equal(mayReplaceManifest(base,{...base,active:true,observedAt:"2026-12-03T12:09:00Z"}),false);
 assert.equal(mayReplaceManifest(base,{...base,revision:6,active:true}),true);
});
test("500 produtos e 10 variações: não trunca o XML",()=>{
 const many={...source,products:Array.from({length:500},(_,i)=>({...source.products[0],id:"30000000-0000-4000-8000-"+String(i+1).padStart(12,"0"),variants:Array.from({length:10},(_,j)=>({...source.products[0].variants[0],id:"40000000-0000-4000-8000-"+String(i*10+j+1).padStart(12,"0"),label:String(j),attributes:{Cor:"Azul",Tamanho:String(j)},meta:{...meta,gtin:null,mpn:"m-"+i+"-"+j}}))}))};
 const result=googleFeed(many,shop,"loja-a.kataluu.com.br",new Map([[key,{width:800,height:800}]]));assert.equal(result.count,5000);assert.equal(result.issues.length,0);
});

test("Google verification renders only a validated token, never pasted markup",async()=>{
 const {googleVerificationToken,googleVerificationMeta}=await import("../src/features/google-feed/site-verification.ts");
 const value="Merchant-Center_123";
 assert.equal(googleVerificationToken('<meta name="google-site-verification" content="'+value+'" />'),value);
 assert.equal(googleVerificationToken(value),value);
 assert.deepEqual(googleVerificationMeta(value),{name:"google-site-verification",content:value});
 for(const input of ['<script>alert(1)</script>','<meta name="google-site-verification" content="ok" onload="alert(1)">','ok" onclick="x','a'.repeat(256)]){
  assert.equal(googleVerificationToken(input),undefined);
  assert.equal(googleVerificationMeta(input),undefined);
 }
});
