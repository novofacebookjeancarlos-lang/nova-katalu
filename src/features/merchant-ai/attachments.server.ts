import {mediaStore} from "../../lib/r2.server";
import {attachmentKey,type Attachment,type AttachmentType} from "./attachments";
export * from "./attachments";
export async function saveAttachments(shop:string,id:string,files:Attachment[]){
 if(!files.length)return [];
 const storage=mediaStore();if(!storage)throw Error("AI_STORAGE");
 const saved:AttachmentType[]=[];
 try{
  for(const [index,file] of files.entries()){
   const response=await storage(attachmentKey(shop,id,index,file.type),{method:"PUT",body:file.blob,headers:{"Content-Type":file.type,"Cache-Control":"private, no-store"}});
   if(!response.ok)throw Error("AI_STORAGE");
   saved.push(file.type);
  }
  return saved;
 }catch(e){
  await Promise.allSettled(saved.map((type,index)=>storage(attachmentKey(shop,id,index,type),{method:"DELETE"})));
  throw e;
 }
}
