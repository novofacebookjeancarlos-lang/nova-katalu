// Configure the generated deployment artifact, before its SHA-256 fingerprint is recorded.
import {readFileSync,writeFileSync} from "node:fs";
export const productionBillingVars = Object.freeze({
 ASAAS_MODE: "production",
 BILLING_DURABLE_DRAIN_ENABLED: "true",
 BILLING_RECONCILE_ENABLED: "true",
 BILLING_CONTROLLED_INITIAL_SALE_ENABLED: "false",
 BILLING_CANONICAL_BUNDLE_ENABLED: "true",
 BILLING_NEW_CONTRACTS_ENABLED: "false",
 BILLING_COMMERCIAL_GATEWAY_PRODUCTION_ENABLED: "false",
});

export function productionWorkerConfig(config){
 const existing=config.triggers?.crons??[];
 if(!Array.isArray(existing)||existing.some(x=>typeof x!=="string"))throw Error("Invalid generated cron configuration");
 // Authenticated Asaas requests reject redirects before forwarding credentials.
 const existingQueues=config.queues??{};
 const producers=(existingQueues.producers??[]).filter(p=>p.binding!=="KATALU_IMPORT_QUEUE");
 const consumers=(existingQueues.consumers??[]).filter(p=>p.queue!=="katalu-mobile-zip-import");
 return {...config,queues:{...existingQueues,
  producers:[...producers,{binding:"KATALU_IMPORT_QUEUE",queue:"katalu-mobile-zip-import"}],
  consumers:[...consumers,{queue:"katalu-mobile-zip-import",max_batch_size:1,max_batch_timeout:0,max_retries:5}],
 },compatibility_flags:[...new Set([...(config.compatibility_flags??[]),"fetch_redirect_error","nodejs_compat_populate_process_env"])],
 vars:{...config.vars,...productionBillingVars},
 triggers:{...config.triggers,crons:[...new Set([
   ...existing.filter(cron=>cron!=="*/5 * * * *"),
   "*/15 * * * *","0 6 * * *",
 ])]},
 observability:{...config.observability,enabled:true,logs:{...config.observability?.logs,enabled:true,invocation_logs:false,head_sampling_rate:1},traces:{...config.observability?.traces,enabled:false}}};
}
if(process.argv[1]&&process.argv[1].endsWith("/configure-production-worker.mjs")){
 if(process.env.WORKER_NAME!=="nova-katalu")throw Error("Unexpected Worker");
 const path=".output/server/wrangler.json";
 const current=JSON.parse(readFileSync(path,"utf8"));
 const next=productionWorkerConfig(current);
 writeFileSync(path,JSON.stringify(next,null,2)+"\n");
 console.info("Production billing runtime, schedules and application logs configured.");
}
