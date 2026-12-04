function tag(xml:string,name:string):string|undefined{
 const opening=`<${name}>`;
 const start=xml.indexOf(opening);
 if(start===-1)return undefined;
 const contentStart=start+opening.length;
 const end=xml.indexOf(`</${name}>`,contentStart);
 return end===-1?undefined:xml.slice(contentStart,end);
}
const unescapeXml=(value:string)=>value.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,(_,entity:string)=>{
 const named:Record<string,string>={amp:"&",lt:"<",gt:">",quot:'"',apos:"'"};
 if(named[entity])return named[entity];
 const n=entity.startsWith("#x")?Number.parseInt(entity.slice(2),16):Number.parseInt(entity.slice(1),10);
 if(!Number.isInteger(n)||n<0||n>0x10ffff)throw Error("Resposta de armazenamento inválida.");
 return String.fromCodePoint(n);
});
export type InventoryEntry={key:string;bytes:number;modifiedAt?:number};
export function parseR2List(xml:string):{entries:InventoryEntry[];next:string|null}{
 if(xml.length>4_000_000||!/<ListBucketResult(?:\s|>)/.test(xml)||!xml.includes("</ListBucketResult>"))throw Error("Resposta de armazenamento inválida.");
 const truncated=tag(xml,"IsTruncated");
 if(truncated!=="true"&&truncated!=="false")throw Error("Paginação inválida.");
 const encoded=tag(xml,"EncodingType")==="url";
 const entries=[...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(match=>{
  const raw=tag(match[1],"Key"),size=tag(match[1],"Size");
  if(raw===undefined||size===undefined||!/^\d+$/.test(size)||!Number.isSafeInteger(Number(size)))throw Error("Objeto inválido.");
  const key=encoded?decodeURIComponent(unescapeXml(raw)):unescapeXml(raw);
  if(!key.startsWith("vitrina-media/"))throw Error("Prefixo inesperado.");
  const modifiedAt=Date.parse(tag(match[1],"LastModified")??"");
  return Number.isFinite(modifiedAt)?{key,bytes:Number(size),modifiedAt}:{key,bytes:Number(size)};
 });
 const count=tag(xml,"KeyCount");
 if(count!==undefined&&(!/^\d+$/.test(count)||Number(count)!==entries.length))throw Error("Inventário incompleto.");
 const token=tag(xml,"NextContinuationToken");
 if(truncated==="true"&&!token)throw Error("Cursor ausente.");
 return {entries,next:truncated==="true"?unescapeXml(token!):null};
}
export function aggregateR2(entries:readonly InventoryEntry[]){
 const buckets=new Map<string,{objects:number;bytes:number}>();let objects=0,bytes=0;
 for(const item of entries){
  const id=/^vitrina-media\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\//i.exec(item.key)?.[1]?.toLowerCase()??"unknown";
  const row=buckets.get(id)??{objects:0,bytes:0};
  row.objects++;row.bytes+=item.bytes;buckets.set(id,row);objects++;bytes+=item.bytes;
 }
 if(!Number.isSafeInteger(bytes))throw Error("Tamanho fora do intervalo.");
 return {objects,bytes,groups:[...buckets].map(([id,row])=>({id,...row})).sort((a,b)=>b.bytes-a.bytes)};
}

export const catalogMediaKey = /^vitrina-media\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/(?:product|logo)\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/;

export function unreferencedMedia(entries: readonly InventoryEntry[], referenced: ReadonlySet<string>, now: number) {
 const cutoff=now-24*60*60*1000;
 return entries.filter(item=>item.modifiedAt!==undefined&&item.modifiedAt<=cutoff&&catalogMediaKey.test(item.key)&&!referenced.has(item.key));
}
