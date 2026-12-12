import {test} from "node:test";
import assert from "node:assert/strict";
import {parseAttachments,attachmentManifest,attachmentKey,MAX_MULTIPART_BYTES} from "../src/features/merchant-ai/attachments.ts";
import {catalogImagePrompt,selectCatalogReferences} from "../src/features/merchant-ai/catalog-image.ts";
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEioAAAAASUVORK5CYII=","base64");
function form(count=1,type="image/png",bytes=png){const f=new FormData();for(let i=0;i<count;i++)f.append("image",new Blob([bytes],{type}),"reference.png");return f;}
test("accepts four valid images and rejects forged signatures, unsupported files and excess size/count",async()=>{
 assert.equal((await parseAttachments(form(4))).length,4);
 await assert.rejects(parseAttachments(form(5)),/AI_ATTACHMENT/);
 await assert.rejects(parseAttachments(form(0)),/AI_ATTACHMENT/);
 await assert.rejects(parseAttachments(form(1,"image/png",Buffer.from("fake"))),/AI_ATTACHMENT/);
 await assert.rejects(parseAttachments(form(1,"image/svg+xml")),/AI_ATTACHMENT/);
 await assert.rejects(parseAttachments(form(1,"image/png",Buffer.alloc(5*1024*1024+1))),/AI_ATTACHMENT/);
 const invalid=new FormData();invalid.append("image","https://example.invalid/image.png");await assert.rejects(parseAttachments(invalid),/AI_ATTACHMENT/);
 assert.equal(MAX_MULTIPART_BYTES,4*5*1024*1024+65536);
});
test("history manifest only permits approved MIME types, bounded slots and private tenant paths",()=>{
 assert.deepEqual(attachmentManifest({katalu_attachment_types:["image/png","image/webp"]}),["image/png","image/webp"]);
 assert.deepEqual(attachmentManifest({katalu_attachment_types:["../../another-store"]}),[]);
 assert.deepEqual(attachmentManifest({katalu_attachment_types:Array(5).fill("image/png")}),[]);
 assert.deepEqual(attachmentManifest(null),[]);
 assert.equal(attachmentKey("tenant-a","turn-a",0,"image/png"),"vitrina-ai/tenant-a/turn-a/attachment-0.png");
 assert.notEqual(attachmentKey("tenant-a","turn-a",0,"image/png"),attachmentKey("tenant-b","turn-a",0,"image/png"));
});
test("uploaded references are primary and do not introduce unrelated catalog items",()=>{
 const catalog=[{id:"a",name:"Biquíni Alana",category_id:"b",photos:["photo"],visible:true},{id:"c",name:"Maiô",category_id:"d",photos:["photo"],visible:true}];
 const categories=[{id:"b",name:"Biquínis"},{id:"d",name:"Maiôs"}];
 assert.deepEqual(selectCatalogReferences(catalog,categories,"Use a foto que enviei","product",true),[]);
 assert.equal(selectCatalogReferences(catalog,categories,"Use a foto do Biquíni Alana","product",true)[0].id,"a");
 assert.throws(()=>selectCatalogReferences(catalog,categories,"Categoria desconhecida","category"),/AI_REFERENCE_REQUIRED/);
 const text=catalogImagePrompt({name:"Loja"},"banner","Use esta imagem","8:3",[{name:"Anexo",category:"Referência"}],1);
 assert.match(text,/REGRA INVIOLÁVEL/);assert.match(text,/referência principal/);assert.match(text,/nunca mercadorias externas/);assert.match(text,/"uploadedCount":1/);
});
