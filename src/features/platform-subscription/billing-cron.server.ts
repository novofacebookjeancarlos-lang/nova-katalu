import { definePlugin } from "nitro";
import { runScheduledJob, type ScheduledJob } from "./billing-diagnostics.ts";
import {runImportTempCleanup} from "../commerce/media-temporary.server.ts";

export default definePlugin((app) => {
  app.hooks.hook("cloudflare:scheduled", async ({ controller, env }) => {
    const bindings=env as Record<string,string|undefined>;
    // Always run the five-minute garbage collector inside the trusted Worker
    // event. It needs no optional HTTP token or separate-bucket flag:
    // mediaTemporaryStoreAsync fences shared-R2 fallback to vitrina-import/
    // keys, and the database independently leases each eligible object.
    // The finance jobs run on a different schedule and are not blocked.
    if(controller.cron==="*/5 * * * *"){
      try{
        const response=await runImportTempCleanup();
        if(!response.ok)console.warn(JSON.stringify({
          event:"scheduled_job",routine:"media-temp-gc",result:"failed",
          httpStatus:response.status,recoveryRequired:true,
        }));
      }catch{
        console.warn(JSON.stringify({
          event:"scheduled_job",routine:"media-temp-gc",result:"failed",
          category:"exception",recoveryRequired:true,
        }));
      }
      return;
    }
    if (controller.cron !== "*/15 * * * *") return;
    const jobs: ScheduledJob[]=[
      {name:"billing",path:"/api/billing/reconcile",header:"x-billing-job-token",token:bindings.BILLING_JOB_TOKEN,enabled:true},
      {name:"bulk-ai",path:"/api/ai?bulk_job=1",header:"x-bulk-ai-job-token",token:bindings.BULK_AI_JOB_TOKEN,enabled:bindings.KATALU_BULK_AI_ENABLED==="true"},
      {name:"google-feed",path:"/api/billing/account?google_feed_job=1",header:"x-google-feed-job-token",token:bindings.GOOGLE_FEED_JOB_TOKEN,enabled:bindings.KATALU_GOOGLE_FEED_ENABLED==="true"},
      {name:"bling",path:"/api/billing/account?bling_sync_job=1",header:"x-billing-job-token",token:bindings.BILLING_JOB_TOKEN,enabled:bindings.KATALU_BLING_ENABLED==="true"&&bindings.KATALU_BLING_SYNC_ENABLED==="true"},
      {name:"accountant",path:"/api/billing/account?accountant_job=1",header:"x-accountant-job-token",token:bindings.ACCOUNTANT_JOB_TOKEN,enabled:bindings.KATALU_ACCOUNTANT_EMAIL_ENABLED==="true"&&bindings.KATALU_ERP_EXPORT_ENABLED==="true"},
    ];
    // Use internal app.fetch, no DNS roundtrip. The official host is not a custom-domain tenant.
    // A failure of one optional integration cannot skip the other scheduled jobs.
    const correlationId=crypto.randomUUID();
    const results=await Promise.allSettled(jobs.filter(job=>job.enabled).map(job=>
      runScheduledJob(job,correlationId,request=>app.fetch(request))));
    if(results.some(r=>r.status==="rejected"))throw Error("Uma ou mais rotinas agendadas incompletas.");
  });
});
