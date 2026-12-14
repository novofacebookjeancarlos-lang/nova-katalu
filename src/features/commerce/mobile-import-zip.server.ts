import {inflateSync} from "fflate";
import {createHash} from "node:crypto";
import {parseManifest} from "../../lib/catalog-import/manifest.ts";
import {maxImageBytes,matchesImageSignature} from "../../lib/image-types.ts";
import type {archiveStorage} from "./mobile-import-r2.server.ts";

type Storage=ReturnType<typeof archiveStorage>;
export type ZipIndexEntry={name:string;offset:number;method:number;compressed:number;expanded:number};
export type ArchivePhoto={reference:string;entry:ZipIndexEntry;finalKey:string;mime:string};
export type ArchivePlan={
 digest:string;categories:string[];categoryPhotos:{name:string;photo:string}[];
 products:ReturnType<typeof parseManifest>["products"];photos:ArchivePhoto[];
};
const maxFiles=6200,maxExpanded=360*1024*1024;
const names=new Set(["catalogo.json","catalog.json"]);
const types:Record<string,string>={jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",avif:"image/avif"};
const textDecoder=new TextDecoder("utf-8",{fatal:true});
function normalizedPath(path:string){
 const name=path.replaceAll("\\","/").replace(/^\.\//,"");
 if(name.startsWith("/")||/^[a-z]:/i.test(name)||name.includes("\0")||
  name.split("/").some(s=>s===".."||s==="."))throw Error("ARCHIVE_UNSAFE_PATH");
 return name;
}
function dataView(bytes:Uint8Array){return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);}
function assertBound(value:number,max:number){
 if(!Number.isSafeInteger(value)||value<0||value>max)throw Error("ARCHIVE_INDEX_INVALID");
}
function photoKey(shop:string,job:string,reference:string,mime:string){
 const bytes=createHash("sha256").update(shop+"|"+job+"|"+reference).digest();
 bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const str=bytes.subarray(0,16).toString("hex");
 const uuid=[str.slice(0,8),str.slice(8,12),str.slice(12,16),str.slice(16,20),str.slice(20,32)].join("-");
 const extension=mime==="image/jpeg"?"jpg":mime.split("/")[1];
 return "vitrina-media/"+shop+"/product/"+uuid+"."+extension;
}
export async function readZipIndex(storage:Storage,key:string,size:number){
 if(size<22||size>150*1024*1024)throw Error("ARCHIVE_SIZE_INVALID");
 const start=Math.max(0,size-65557),last=await storage.bytes(key,start,size-1),view=dataView(last);
 let eocd=-1;
 for(let i=last.length-22;i>=0;i--){
  if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}
 }
 if(eocd<0||eocd+22>last.length||view.getUint16(eocd+20,true)!==last.length-eocd-22)
  throw Error("ARCHIVE_ZIP_INVALID");
 const count=view.getUint16(eocd+10,true),length=view.getUint32(eocd+12,true),offset=view.getUint32(eocd+16,true);
 if(view.getUint16(eocd+4,true)!==0||view.getUint16(eocd+6,true)!==0||
    view.getUint16(eocd+8,true)!==count||count<1||count>maxFiles||
    count===65535||length===0xffffffff||offset===0xffffffff||length>5500000||offset+length>size)
  throw Error("ARCHIVE_ZIP_UNSUPPORTED");
 const central=await storage.bytes(key,offset,offset+length-1),directory=dataView(central);
 const entries:ZipIndexEntry[]=[];const seen=new Set<string>();let cursor=0,expanded=0;
 for(let i=0;i<count;i++){
  if(cursor+46>central.length||directory.getUint32(cursor,true)!==0x02014b50)
   throw Error("ARCHIVE_DIRECTORY_INVALID");
  const flags=directory.getUint16(cursor+8,true),method=directory.getUint16(cursor+10,true);
  const compressed=directory.getUint32(cursor+20,true),uncompressed=directory.getUint32(cursor+24,true);
  const fileNameLen=directory.getUint16(cursor+28,true),extra=directory.getUint16(cursor+30,true),comment=directory.getUint16(cursor+32,true);
  const localOffset=directory.getUint32(cursor+42,true);
  if(flags&1||(![0,8].includes(method))||!fileNameLen||fileNameLen>1024||
    localOffset===0xffffffff||compressed===0xffffffff||uncompressed===0xffffffff||
    cursor+46+fileNameLen+extra+comment>central.length)
   throw Error("ARCHIVE_ENTRY_UNSUPPORTED");
  const name=normalizedPath(textDecoder.decode(central.subarray(cursor+46,cursor+46+fileNameLen)));
  cursor+=46+fileNameLen+extra+comment;
  if(name.endsWith("/"))continue;
  const ext=name.split(".").at(-1)?.toLowerCase()??"";
  if(!names.has(name.split("/").at(-1)??"")&&!Object.hasOwn(types,ext))continue;
  if(seen.has(name)||!compressed||!uncompressed||uncompressed>maxImageBytes||compressed>5500000)
   throw Error("ARCHIVE_FILE_INVALID");
  seen.add(name);expanded+=uncompressed;
  if(expanded>maxExpanded)throw Error("ARCHIVE_EXPANSION_LIMIT");
  assertBound(localOffset,size-30);
  entries.push({name,offset:localOffset,method,compressed,expanded:uncompressed});
 }
 if(cursor!==central.length)throw Error("ARCHIVE_DIRECTORY_LENGTH");
 return entries;
}
export async function readZipEntry(storage:Storage,key:string,entry:ZipIndexEntry){
 const header=await storage.bytes(key,entry.offset,entry.offset+29),view=dataView(header);
 if(view.getUint32(0,true)!==0x04034b50||view.getUint16(8,true)!==entry.method)
  throw Error("ARCHIVE_LOCAL_HEADER_INVALID");
 const dataOffset=entry.offset+30+view.getUint16(26,true)+view.getUint16(28,true);
 const compressed=await storage.bytes(key,dataOffset,dataOffset+entry.compressed-1);
 const expanded=entry.method===0?compressed:inflateSync(compressed);
 if(expanded.length!==entry.expanded||expanded.length>maxImageBytes)
  throw Error("ARCHIVE_ENTRY_SIZE_MISMATCH");
 return expanded;
}
export async function planZipImport(storage:Storage,key:string,size:number,shop:string,job:string,digest:string):Promise<ArchivePlan>{
 if(!/^[0-9a-f]{64}$/.test(digest))throw Error("ARCHIVE_DIGEST_INVALID");
 const entries=await readZipIndex(storage,key,size);
 const manifestEntries=entries.filter(x=>names.has(x.name.split("/").at(-1)??""));
 if(manifestEntries.length!==1)throw Error("ARCHIVE_MANIFEST_MISSING");
 const bytes=await readZipEntry(storage,key,manifestEntries[0]);
 const parsed=parseManifest(JSON.parse(textDecoder.decode(bytes)));
 const references=new Set([
  ...parsed.categoryPhotos.map(c=>c.photo),
  ...parsed.products.flatMap(p=>[...p.photos,...p.variants.map(v=>v.photo).filter(Boolean)]),
 ]);
 const photos:ArchivePhoto[]=[];
 for(const original of references){
  const reference=normalizedPath(original);
  const matches=entries.filter(e=>e.name===reference||e.name.endsWith("/"+reference));
  if(!reference||matches.length!==1)throw Error("ARCHIVE_PHOTO_MISSING_OR_AMBIGUOUS");
  const entry=matches[0];
  const ext=reference.split(".").at(-1)?.toLowerCase()??"";
  const mime=types[ext];
  if(!mime)throw Error("ARCHIVE_PHOTO_TYPE_INVALID");
  photos.push({reference:original,entry,finalKey:photoKey(shop,job,original,mime),mime});
 }
 return {...parsed,photos,digest};
}
export function photoUrl(photo:ArchivePhoto){
 return "https://app.kataluu.com.br/api/media?key="+encodeURIComponent(photo.finalKey);
}
export function prepareImportBatch(plan:ArchivePlan,index:number){
 const total=Math.ceil(plan.products.length/100);
 if(!Number.isInteger(index)||index<0||index>=total)throw Error("ARCHIVE_BATCH_INVALID");
 const subset=plan.products.slice(index*100,(index+1)*100);
 const urls=new Map(plan.photos.map(p=>[p.reference,photoUrl(p)]));
 return {
  digest:total===1?plan.digest:createHash("sha256").update(plan.digest+":batch:"+index).digest("hex"),
  products:subset.map(p=>({...p,photos:p.photos.map(path=>urls.get(path)??""),variants:p.variants.map(v=>({...v,photo:v.photo?urls.get(v.photo)??null:null}))})),
  categories:plan.categories,
  categoryPhotos:plan.categoryPhotos.map(p=>({name:p.name,photo:urls.get(p.photo)??""})),
 };
}
export async function verifyAndExtractPhoto(storage:Storage,archive:string,photo:ArchivePhoto){
 const bytes=await readZipEntry(storage,archive,photo.entry);
 if(!matchesImageSignature(photo.mime,bytes))throw Error("ARCHIVE_IMAGE_SIGNATURE_INVALID");
 return bytes;
}
