import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {MerchantProduct} from "../../components/merchant/types";
import {RefreshCw} from "lucide-react";
import {ActionButton,InlineStatus,Panel,Stack,StatGrid} from "../../ui/vitrina/primitives";
import {LoadingState} from "../../ui/vitrina/dashboard";
import {parseMarketplaceSummary,type MarketplaceSummary} from "./merchant-summary";
import type {MarketplaceChannel} from "./contract";
import {MarketplaceChannelCard,MarketplaceChannelDetails,MarketplaceSteps,ProductPreparation} from "./merchant-guide";
import "./merchant-workspace.css";

export function MarketplaceWorkspace({db,storeId,products}:{db:SupabaseClient;storeId:string;products:readonly MerchantProduct[]|null}){
 const [refresh,setRefresh]=useState(0);
 const [result,setResult]=useState<MarketplaceSummary|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(false);
 const [selected,setSelected]=useState<MarketplaceChannel|null>(null);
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
 return <Stack gap={6} className="marketplace-workspace" role="region" aria-label="Gerenciamento multicanal">
   <Panel title="Venda em mais lugares" description="Gerencie seus produtos e acompanhe as vendas de diferentes canais sem sair da Katáluu."
     actions={<ActionButton type="button" variant="secondary" busy={loading} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16} aria-hidden="true"/>Atualizar</ActionButton>}>
     <InlineStatus tone="info">Estamos preparando os canais de venda. Por enquanto, não é possível conectar contas ou publicar anúncios. Você já pode revisar seus produtos.</InlineStatus>
     {loading&&<LoadingState label="Consultando canais de venda"/>}
     {error&&<InlineStatus tone="danger">Não foi possível consultar os canais. Atualize para tentar novamente.</InlineStatus>}
     {current&&<StatGrid role="region" aria-label="Canais de venda disponíveis para consulta">
       {current.channels.map(row=><MarketplaceChannelCard key={row.channel} row={row} onDetails={()=>setSelected(row.channel)}/>)}
     </StatGrid>}
   </Panel>
   <ProductPreparation products={products}/>
   <Panel title="Como vai funcionar" description="Você continuará administrando os produtos e o estoque na sua loja. Veja as etapas planejadas para quando os canais estiverem disponíveis.">
     <MarketplaceSteps/>
   </Panel>
   {details&&<MarketplaceChannelDetails row={details} onClose={()=>setSelected(null)}/>}
 </Stack>;
}
