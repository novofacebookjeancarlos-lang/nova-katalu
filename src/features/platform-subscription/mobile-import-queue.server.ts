import {definePlugin} from "nitro";
import {consumeMobileArchiveBatch,mobileImportQueue} from "../commerce/mobile-import-worker.server.ts";

type Batch={queue:string;messages:{body:unknown;ack:()=>void;retry:(options?:{delaySeconds?:number})=>void}[]};
type Queue={send:(body:{jobId:string})=>Promise<void>};
export default definePlugin(app=>{
 app.hooks.hook("cloudflare:queue",async context=>{
  const batch=context.batch as Batch;
  if(batch.queue!=="katalu-mobile-zip-import")return;
  const queue=((context as unknown as {env?:{KATALU_IMPORT_QUEUE?:Queue}}).env?.KATALU_IMPORT_QUEUE)
   ??await mobileImportQueue();
  if(!queue)throw Error("ARCHIVE_QUEUE_UNAVAILABLE");
  await consumeMobileArchiveBatch(batch,queue);
 });
});
