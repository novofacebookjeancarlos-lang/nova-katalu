// Configure the generated deployment artifact, before its SHA-256 fingerprint is recorded.
import {readFileSync,writeFileSync} from "node:fs";
export function productionWorkerConfig(config){
 const existing=config.triggers?.crons??[];
 if(!Array.isArray(existing)||existing.some(x=>typeof x!=="string"))throw Error("Invalid generated cron configuration");
 return {...config,triggers:{...config.triggers,crons:[...new Set([...existing,"*/15 * * * *","*/5 * * * *"])]},
 observability:{...config.observability,enabled:true,logs:{...config.observability?.logs,enabled:true,invocation_logs:false,head_sampling_rate:1},traces:{...config.observability?.traces,enabled:false}}};
}
if(process.argv[1]&&process.argv[1].endsWith("/configure-production-worker.mjs")){
 if(process.env.WORKER_NAME!=="nova-katalu")throw Error("Unexpected Worker");
 const path=".output/server/wrangler.json";
 const current=JSON.parse(readFileSync(path,"utf8"));
 const next=productionWorkerConfig(current);
 writeFileSync(path,JSON.stringify(next,null,2)+"\n");
 console.info("Production schedules and sanitized application logs configured.");
}
