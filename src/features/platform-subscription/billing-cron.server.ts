import { definePlugin } from "nitro";
import { runScheduledJob, type ScheduledJob } from "./billing-diagnostics.ts";

export default definePlugin((app) => {
  app.hooks.hook("cloudflare:scheduled", async ({ controller, env }) => {
    const bindings=env as Record<string,string|undefined>;
    // An independent five-minute job clears ONLY the private import bucket.
    // It must not delay payments, stock, checkout, Bling or Google Shopping.
    if(controller.cron==="*/5 * * * *"){
      const job:ScheduledJob={
        name:"media-temp-gc",path:"/api/media?temp_cleanup=1",
        header:"x-media-temp-gc-token",token:bindings.MEDIA_TEMP_GC_TOKEN,
        enabled:!!bindings.MEDIA_TEMP_GC_TOKEN&&
          !!bindings.R2_TEMP_BUCKET_NAME&&bindings.R2_TEMP_BUCKET_NAME!==bindings.R2_BUCKET_NAME,
      };
      if(job.enabled)await runScheduledJob(job,crypto.randomUUID(),request=>app.fetch(request));
      else console.warn(JSON.stringify({event:"scheduled_job",routine:"media-temp-gc",category:"configuration",result:"failed",recoveryRequired:true}));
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
