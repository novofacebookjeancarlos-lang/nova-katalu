// Configure the generated deployment artifact, before its SHA-256 fingerprint is recorded.
import {readFileSync,writeFileSync} from "node:fs";
export const privateImportBucket = "nova-katalu-import-temp";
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
 const tempBinding="KATALU_PRIVATE_IMPORT_R2";
 const currentR2=config.r2_buckets??[];
 if(!Array.isArray(currentR2)||currentR2.some(x=>x?.binding===tempBinding&&x.bucket_name!==privateImportBucket))
  throw Error("Import staging binding conflicts with another R2 bucket");
 // Never replace or reuse the definitive media bucket for temporary images.
 return {...config,r2_buckets:[...currentR2.filter(x=>x?.binding!==tempBinding),
  {binding:tempBinding,bucket_name:privateImportBucket}],compatibility_flags:[...new Set([...(config.compatibility_flags??[]),"fetch_redirect_error"])],
 vars:{...config.vars,...productionBillingVars},
 triggers:{...config.triggers,crons:[...new Set([...existing,"*/15 * * * *","*/5 * * * *"])]},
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
