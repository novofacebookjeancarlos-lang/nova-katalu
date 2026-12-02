import {test} from "node:test";
import assert from "node:assert/strict";
import {selectCatalogReferences,catalogPhotoKey,catalogImagePrompt} from "../src/features/merchant-ai/catalog-image.ts";
const shop="8f837f98-70da-4c58-98d5-1d29c648b584";
const other="00000000-0000-4000-8000-000000000001";
const file="7de1c048-00bb-4e32-969d-11e4a2da85ff.webp";
const media=(s)=>"https://kataluu.com.br/api/media?key="+encodeURIComponent("vitrina-media/"+s+"/product/"+file);
const categories=[{id:"a",name:"Biquínis"},{id:"b",name:"Maiôs"},{id:"c",name:"Quimonos"}];
const products=[
 {id:"1",name:"Biquíni Alana Sunset",category_id:"a",photos:[media(shop)],visible:true},
 {id:"2",name:"Biquíni Amalfi",category_id:"a",photos:[media(shop)],visible:true},
 {id:"3",name:"Maiô Tropical",category_id:"b",photos:[media(shop)],visible:true},
 {id:"4",name:"Quimono Floral",category_id:"c",photos:[media(shop)],visible:true},
 {id:"5",name:"Tênis secreto",category_id:null,photos:[media(shop)],visible:false}
];
test("generic beachwear banner uses visible products across real categories",()=>{
 const refs=selectCatalogReferences(products,categories,"Crie um banner de lançamento","banner");
 assert.equal(refs.length,3);assert.equal(new Set(refs.map(p=>p.category)).size,3);assert.ok(refs.every(p=>p.id!=="5"));
 const text=catalogImagePrompt({name:"Loja"},"banner","Crie um banner","8:3",refs);
 assert.match(text,/Biquíni/);assert.match(text,/Maiô/);assert.match(text,/Quimono/);assert.doesNotMatch(text,/Tênis secreto/);assert.match(text,/não adicione outros produtos/);
});
test("category and explicit product select matching real items",()=>{
 assert.ok(selectCatalogReferences(products,categories,"Arte para Biquínis","category").every(p=>p.category==="Biquínis"));
 assert.deepEqual(selectCatalogReferences(products,categories,"Melhore a foto do Biquíni Alana Sunset","product").map(p=>p.id),["1"]);
 assert.throws(()=>selectCatalogReferences(products,categories,"Foto de produto","product"),/AI_REFERENCE_REQUIRED/);
});
test("empty catalog and unrelated merchant vertical",()=>{
 assert.deepEqual(selectCatalogReferences([],[],"Crie banner","banner"),[]);
 const supplements=[{id:"6",name:"Creatina",category_id:"s",photos:[media(other)],visible:true}];
 assert.equal(selectCatalogReferences(supplements,[{id:"s",name:"Suplementos"}],"Crie um banner","banner")[0].name,"Creatina");
});
test("photo keys deny cross tenant, arbitrary host, traversal and non-media paths",()=>{
 assert.equal(catalogPhotoKey(media(shop),shop),"vitrina-media/"+shop+"/product/"+file);
 assert.equal(catalogPhotoKey(media(other),shop),undefined);
 assert.equal(catalogPhotoKey(media(shop).replace("kataluu.com.br","evil.example"),shop),undefined);
 assert.equal(catalogPhotoKey(media(shop).replace("/api/media","/api/other"),shop),undefined);
 assert.equal(catalogPhotoKey("https://kataluu.com.br/api/media?key="+encodeURIComponent("vitrina-media/"+shop+"/product/../"+file),shop),undefined);
});
