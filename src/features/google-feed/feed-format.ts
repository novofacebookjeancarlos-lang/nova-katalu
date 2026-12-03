import {validStoreSlug} from "../../lib/host-routing.ts";
export type VariantMeta={brand:string|null;gtin:string|null;mpn:string|null;identifier_exists:boolean;condition:"new"|"used"|"refurbished";google_category:string|null;gender:string|null;age_group:string|null};
export type FeedVariant={id:string;label:string;stock:number;price_cents:number|null;photo:string|null;attributes:Record<string,string>;meta:VariantMeta|null};
export type FeedProduct={id:string;name:string;description:string;price_cents:number;sale_price_cents:number|null;photos:string[];variants:FeedVariant[]};
export type FeedSource={slug:string;name:string;settings:{showPromotion?:boolean};products:FeedProduct[]};
type Size={width:number;height:number};
export type FeedIssue={variantId:string;product:string;reason:string};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const escapeXml=(text:unknown)=>String(text??"").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]!));
const plain=(text:string,max:number)=>[...text.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim()].slice(0,max).join("");
const money=(c:number)=>(c/100).toFixed(2)+" BRL";
export function validGtin(value:string){
 if(!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)||/^0+$/.test(value))return false;
 const digits=value.split("").map(Number),check=digits.pop()!;
 const sum=digits.reverse().reduce((n,d,i)=>n+d*(i%2===0?3:1),0);
 return (10-sum%10)%10===check;
}
export function feedImageKey(photo:string,shop:string){
 try{
  const url=new URL(photo,"https://kataluu.com.br");if(url.protocol!=="https:"||url.port||url.username||url.password||url.pathname!=="/api/media"||!(url.hostname==="kataluu.com.br"||url.hostname.endsWith(".kataluu.com.br")))return null;
  const key=url.searchParams.get("key");if(!key||!key.startsWith("vitrina-media/"+shop+"/product/")||!/^vitrina-media\/[0-9a-f-]{36}\/product\/[0-9a-f-]{36}\.(jpg|png|webp|avif)$/i.test(key))return null;
  return key;
 }catch{return null;}
}
export function variantLink(host:string,slug:string,product:string,variant:string){
 if(!validStoreSlug(slug)||!uuid.test(product)||!uuid.test(variant)||!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(host))throw Error("FEED_LINK");
 const path=host===slug+".kataluu.com.br"?"/produto/"+product:"/loja/"+slug+"/produto/"+product;
 return "https://"+host+path+"?variant="+encodeURIComponent(variant);
}
export function googleFeed(source:FeedSource,shop:string,host:string,dimensions:Map<string,Size>){
 const items:string[]=[],rows:Record<string,string>[]=[],issues:FeedIssue[]=[];
 const tag=(k:string,v:string)=>"<g:"+k+">"+escapeXml(v)+"</g:"+k+">";
 for(const p of source.products)for(const v of p.variants){
  const issue=(reason:string)=>issues.push({variantId:v.id,product:p.name,reason});
  const title=plain(p.name+(p.variants.length>1?" - "+v.label:""),150),description=plain(p.description,5000);
  if(!uuid.test(p.id)||!uuid.test(v.id)||!title||!description){issue("Nome, descrição ou ID inválido");continue;}
  const amount=v.price_cents??p.sale_price_cents??p.price_cents;
  if(!Number.isSafeInteger(amount)||amount<=0||!Number.isSafeInteger(v.stock)||v.stock<0){issue("Preço ou estoque inválido");continue;}
  const m=v.meta;
  if(!m){issue("Preencha os identificadores do Google");continue;}
  const brand=plain(m.brand??"",70),gtin=(m.gtin??"").trim(),mpn=plain(m.mpn??"",70);
  if(gtin&&!validGtin(gtin)){issue("GTIN inválido");continue;}
  if(m.identifier_exists&&(!brand||(!gtin&&!mpn))){issue("Informe marca e GTIN ou MPN");continue;}
  if(!m.identifier_exists&&(gtin||mpn||brand)){issue("Identificadores conflitantes");continue;}
  const attrs=v.attributes??{};
  const color=plain(attrs.Cor??attrs.cor??attrs.color??"",100),size=plain(attrs.Tamanho??attrs.tamanho??attrs.size??"",100);
  if(p.variants.length>1&&!color&&!size){issue("Variação sem cor ou tamanho identificável");continue;}
  const apparel=!!m.google_category&&["1604","187","166","212"].includes(m.google_category.trim());
  if(apparel&&(!color||!size||!m.gender||!m.age_group)){issue("Vestuário/calçados: cor, tamanho, gênero e idade obrigatórios");continue;}
  const imageKey=feedImageKey(v.photo||p.photos[0]||"",shop);
  const d=imageKey?dimensions.get(imageKey):undefined;
  if(!imageKey||!d||d.width<500||d.height<500){issue("Foto original precisa ter pelo menos 500 × 500 px");continue;}
  const promo=v.price_cents==null&&p.sale_price_cents!=null&&p.sale_price_cents>0&&p.sale_price_cents<p.price_cents&&source.settings.showPromotion!==false;
  const row:Record<string,string>={id:v.id,title,description,link:variantLink(host,source.slug,p.id,v.id),image_link:"https://kataluu.com.br/api/media?key="+encodeURIComponent(imageKey),
    availability:v.stock>0?"in_stock":"out_of_stock",price:money(promo?p.price_cents:amount),condition:m.condition,identifier_exists:m.identifier_exists?"yes":"no"};
  if(promo)row.sale_price=money(amount);
  if(brand)row.brand=brand;if(gtin)row.gtin=gtin;if(mpn)row.mpn=mpn;
  if(m.google_category)row.google_product_category=m.google_category;
  if(color)row.color=color;if(size)row.size=size;if(m.gender)row.gender=m.gender;if(m.age_group)row.age_group=m.age_group;
  if(p.variants.length>1){row.item_group_id=p.id;row.item_group_title=plain(p.name,150);}
  rows.push(row);items.push("<item>"+Object.entries(row).map(([k,val])=>tag(k,val)).join("")+"</item>");
 }
 const xml='<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>'+escapeXml(source.name)+'</title><link>https://'+escapeXml(host)+'/</link><description>Catálogo de produtos</description>'+items.join("")+'</channel></rss>';
 const columns=["id","title","description","link","image_link","availability","price","sale_price","condition","brand","gtin","mpn","identifier_exists","item_group_id","item_group_title","color","size","google_product_category","gender","age_group"];
 const tsv=[columns.join("\t"),...rows.map(r=>columns.map(k=>(r[k]??"").replace(/[\t\r\n]/g," ")).join("\t"))].join("\n");
 return {xml,tsv,count:items.length,issues};
}
export function selectedFeedVariant(search:string,variants:{id:string}[]){
 const id=new URLSearchParams(search).get("variant");return variants.find(v=>v.id===id)?.id;
}
