import {useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {MerchantProduct} from "../../components/merchant/types";
import {RefreshCw} from "lucide-react";
import {UiIsland,Button as ActionButton,InlineNotice as InlineStatus,Card as Panel,Skeleton} from "../../ui";
import {WorkspaceActions as Cluster} from "../../ui/patterns/layout";
import {parseMarketplaceSummary,type MarketplaceSummary} from "./merchant-summary";
import type {MarketplaceChannel} from "./contract";
import {MarketplaceChannelCard,MarketplaceChannelDetails,MarketplaceSteps,ProductPreparation} from "./merchant-guide";

export function MarketplaceWorkspace({db,storeId,products}:{db:SupabaseClient;storeId:string;products:readonly MerchantProduct[]|null}){
 const [refresh,setRefresh]=useState(0);
 const [result,setResult]=useState<MarketplaceSummary|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(false);
 const [selected,setSelected]=useState<MarketplaceChannel|null>(null);
 const detailTrigger=useRef<HTMLButtonElement|null>(null);
 useEffect(()=>{
   const controller=new AbortController();
   setLoading(true);setError(false);setResult(null);setSelected(null);
   async function load(){
     try{
       const {data}=await db.auth.getSession();
       if(controller.signal.aborted)return;
       if(!data.session?.access_token)throw Error("session");
       const query=new URLSearchParams({storeId,view:"marketplaces"});
       const response=await fetch("/api/integrations/status?"+query,{headers:{Authorization:"Bearer "+data.session.access_token},
         cache:"no-store",signal:controller.signal});
       if(!response.ok)throw Error("status");
       const parsed=parseMarketplaceSummary(await response.json(),storeId);
       if(!parsed)throw Error("scope");
       if(!controller.signal.aborted)setResult(parsed);
     }catch{if(!controller.signal.aborted)setError(true);}
     finally{if(!controller.signal.aborted)setLoading(false);}
   }
   void load();
   return ()=>controller.abort();
 },[db,storeId,refresh]);
 const current=!loading&&result?.storeId===storeId?result:null;
 const details=current?.channels.find(row=>row.channel===selected);
 return <UiIsland><div className="pt-stack" role="region" aria-label="Venda em outros canais">
   <Panel title="Venda em outros canais" description="Em breve, você poderá vender no Mercado Livre, na Shopee e no TikTok Shop usando seus produtos da Katáluu."
     >
     <Cluster><ActionButton type="button" variant="secondary" busy={loading} onClick={()=>setRefresh(n=>n+1)}>{!loading&&<RefreshCw size={16} aria-hidden="true"/>}{loading?"Atualizando…":"Atualizar"}</ActionButton></Cluster>
     <InlineStatus tone="info">As conexões ainda não estão disponíveis. Você não precisa configurar nada agora. Comece revisando seus produtos abaixo.</InlineStatus>
     {loading&&<Skeleton label="Consultando canais de venda"/>}
     {error&&<InlineStatus tone="danger">Não foi possível carregar os canais. Clique em Atualizar para tentar novamente.</InlineStatus>}
     {current&&<div className="pt-form-grid" role="region" aria-label="Canais de venda em breve">
       {current.channels.map(row=><MarketplaceChannelCard key={row.channel} row={row} onDetails={trigger=>{detailTrigger.current=trigger;setSelected(row.channel);}}/>)}
     </div>}
   </Panel>
   <ProductPreparation products={products}/>
   <Panel title="Como vai funcionar" description="Quando os canais forem liberados, siga estes três passos. Você continuará cuidando dos seus produtos e estoque na Katáluu.">
     <MarketplaceSteps/>
   </Panel>
   {details&&<MarketplaceChannelDetails row={details} returnFocus={detailTrigger.current} onClose={()=>setSelected(null)}/>}
 </div></UiIsland>;
}
