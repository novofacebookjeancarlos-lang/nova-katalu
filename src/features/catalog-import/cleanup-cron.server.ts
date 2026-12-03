import { definePlugin } from "nitro";
import { importCron, sweepImports, type ImportBucket } from "../../lib/catalog-import/temporary";
export default definePlugin(app => {
  app.hooks.hook("cloudflare:scheduled", async ({ controller, env }) => {
    if (controller.cron !== importCron) return;
    const bucket = (env as { IMPORT_TEMP?: ImportBucket }).IMPORT_TEMP;
    if (!bucket) throw new Error("Binding privado IMPORT_TEMP indisponível.");
    const result = await sweepImports(bucket);
    console.info("import_cleanup", JSON.stringify(result));
    if (result.failures) throw new Error("Limpeza de importações com falhas; nova tentativa no próximo ciclo.");
  });
});
