import {definePlugin} from "nitro";
import {adminDb} from "../../lib/admin-db.server.ts";
import {marketplaceComposition} from "./composition.server.ts";
import {runMarketplaceCron} from "./cron-runner.server.ts";
import {marketplaceRegistrations} from "./registry.server.ts";

export default definePlugin(app=>{
  app.hooks.hook("cloudflare:scheduled",async({controller,env})=>{
    if(controller.cron!=="*/15 * * * *")return;
    const bindings=env as Record<string,string|undefined>;
    if(bindings.MARKETPLACE_ENGINE_ENABLED!=="true")return;
    const active=marketplaceRegistrations.filter(r=>r.sandboxReady&&bindings[r.enabledFlag]==="true"&&
      (bindings[r.modeFlag]??"sandbox")==="sandbox");
    if(!active.length)return; // no DB access until a verified sandbox adapter is registered
    try{
      const db=adminDb();
      const result=await runMarketplaceCron(active.map(r=>({adapter:r.adapter,
        ports:marketplaceComposition(db,r.adapter.channel,r.refresh),enabled:true,sandboxReady:true})));
      const record={event:"marketplace_cron",...result};
      if(result.failures)console.warn(JSON.stringify(record));else console.info(JSON.stringify(record));
    }catch{console.warn(JSON.stringify({event:"marketplace_cron",result:"failed"}));}
  });
});
