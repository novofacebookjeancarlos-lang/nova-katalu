import {runMarketplaceBatch} from "./engine.server.ts";
import type {MarketplaceAdapter,MarketplacePorts,MarketplaceChannel} from "./contract.ts";

export type MarketplaceCronEntry=Readonly<{
  adapter:MarketplaceAdapter; ports:MarketplacePorts; sandboxReady:boolean; enabled:boolean;
}>;

/** Bounded independent drain. No provider-specific scheduling, no route and no
 * financial queue access. Deadline is checked between jobs; future adapters
 * must enforce short HTTP timeouts and never run an unbounded page loop. */
export async function runMarketplaceCron(entries:readonly MarketplaceCronEntry[],
  options:{now?:()=>number;budgetMs?:number;maxJobs?:number}={}){
  const now=options.now??Date.now;
  const start=now(),budget=Math.min(25000,Math.max(0,options.budgetMs??20000));
  const maxJobs=Math.min(5,Math.max(0,Math.floor(options.maxJobs??5)));
  let claimed=0,completed=0,deferred=0,scheduled=0,failures=0;
  const channels=new Set<MarketplaceChannel>();
  const ready=entries.filter(e=>{
    if(!e.enabled||!e.sandboxReady||channels.has(e.adapter.channel))return false;
    channels.add(e.adapter.channel);return true;
  });
  if(!ready.length)return {claimed,completed,deferred,scheduled,failures};
  const offset=Math.floor(start/900000)%ready.length;
  for(let i=0;i<ready.length&&claimed<maxJobs&&now()-start<budget;i++){
    const e=ready[(i+offset)%ready.length];
    try{
      if(e.adapter.setStock&&e.ports.scheduleStock)
        scheduled+=await e.ports.scheduleStock(e.adapter.channel,"sandbox",5);
      if(now()-start>=budget)break;
      const batch=await runMarketplaceBatch(e.adapter,e.ports,"sandbox",{limit:1,now});
      claimed+=batch.claimed;completed+=batch.completed;deferred+=batch.deferred;
    }catch{failures++;}
  }
  return {claimed,completed,deferred,scheduled,failures};
}
