import { definePlugin } from "nitro";

export default definePlugin((app) => {
  app.hooks.hook("cloudflare:scheduled", async ({ controller, env }) => {
    if (controller.cron !== "*/15 * * * *") return;
    const token = (env as { BILLING_JOB_TOKEN?: string }).BILLING_JOB_TOKEN;
    if (!token || token.length < 24) throw new Error("Segredo de conciliação indisponível.");

    const response = await app.fetch(new Request("https://billing.internal/api/billing/reconcile", {
      method: "POST",
      headers: { "x-billing-job-token": token },
    }));
    if (!response.ok) throw new Error(`Conciliação Asaas retornou HTTP ${response.status}.`);
    console.info("Conciliação Asaas concluída.");
  });
});
