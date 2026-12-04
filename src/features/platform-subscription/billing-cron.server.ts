import { definePlugin } from "nitro";

export default definePlugin((app) => {
  app.hooks.hook("cloudflare:scheduled", async ({ controller, env }) => {
    if (controller.cron !== "*/15 * * * *") return;
    const bindings=env as Record<string,string|undefined>;
    const jobs=[
      {name:"billing",path:"/api/billing/reconcile",header:"x-billing-job-token",token:bindings.BILLING_JOB_TOKEN,enabled:true},
      {name:"bulk-ai",path:"/api/ai?bulk_job=1",header:"x-bulk-ai-job-token",token:bindings.BULK_AI_JOB_TOKEN,enabled:bindings.KATALU_BULK_AI_ENABLED==="true"},
      {name:"google-feed",path:"/api/billing/account?google_feed_job=1",header:"x-google-feed-job-token",token:bindings.GOOGLE_FEED_JOB_TOKEN,enabled:bindings.KATALU_GOOGLE_FEED_ENABLED==="true"},
      {name:"bling",path:"/api/billing/account?bling_sync_job=1",header:"x-billing-job-token",token:bindings.BILLING_JOB_TOKEN,enabled:bindings.KATALU_BLING_ENABLED==="true"&&bindings.KATALU_BLING_SYNC_ENABLED==="true"},
      {name:"accountant",path:"/api/billing/account?accountant_job=1",header:"x-accountant-job-token",token:bindings.ACCOUNTANT_JOB_TOKEN,enabled:bindings.KATALU_ACCOUNTANT_EMAIL_ENABLED==="true"&&bindings.KATALU_ERP_EXPORT_ENABLED==="true"},
    ];
    // Use internal app.fetch, no DNS roundtrip. The official host is not a custom-domain tenant.
    // A failure of one optional integration cannot skip the other scheduled jobs.
    const results=await Promise.allSettled(jobs.filter(job=>job.enabled).map(async job=>{
      if(!job.token||job.token.length<24)throw Error(job.name+": configuração ausente.");
      const response=await app.fetch(new Request("https://kataluu.com.br"+job.path,{method:"POST",headers:{[job.header]:job.token}}));
      if(!response.ok)throw Error(job.name+": HTTP "+response.status);
      console.info(job.name+": job concluído.");
    }));
    if(results.some(r=>r.status==="rejected"))throw Error("Uma ou mais rotinas agendadas incompletas.");
  });
});
