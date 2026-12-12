import {matchesImageSignature,maxImageBytes} from "../../lib/image-types.ts";
export const MAX_ATTACHMENTS=4;
export const MAX_MULTIPART_BYTES=MAX_ATTACHMENTS*maxImageBytes+65536;
export const attachmentTypes=["image/jpeg","image/png","image/webp"] as const;
export type AttachmentType=typeof attachmentTypes[number];
export type Attachment={type:AttachmentType;blob:Blob};
export function isAttachmentType(type:unknown):type is AttachmentType{return typeof type==="string"&&attachmentTypes.some(t=>t===type);}
export function attachmentManifest(usage:unknown):AttachmentType[]{
 if(!usage||typeof usage!=="object"||!("katalu_attachment_types" in usage))return [];
 const list=usage.katalu_attachment_types;
 return Array.isArray(list)&&list.length<=MAX_ATTACHMENTS&&list.every(isAttachmentType)?list:[];
}
export function attachmentKey(shop:string,id:string,index:number,type:AttachmentType){
 return "vitrina-ai/"+shop+"/"+id+"/attachment-"+index+"."+(type==="image/jpeg"?"jpg":type.split("/")[1]);
}
export async function parseAttachments(form:FormData):Promise<Attachment[]>{
 const files=form.getAll("image");
 if(files.length<1||files.length>MAX_ATTACHMENTS)throw Error("AI_ATTACHMENT");
 const result:Attachment[]=[];
 for(const file of files){
  if(typeof file==="string"||!isAttachmentType(file.type)||!file.size||file.size>maxImageBytes)throw Error("AI_ATTACHMENT");
  const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());
  if(!matchesImageSignature(file.type,bytes))throw Error("AI_ATTACHMENT");
  result.push({type:file.type,blob:file});
 }
 return result;
}
