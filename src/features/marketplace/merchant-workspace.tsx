import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {RefreshCw,Store} from "lucide-react";
import {ActionButton,DataTable,InlineStatus,Panel,Stack,StatusBadge} from "../../ui/vitrina/primitives";
import {marketplaceLabels,parseMarketplaceSummary,type MarketplaceSummary} from "./merchant-summary";

const connectionText={none:"Não conectada",recorded_unverified:"Registro não verificado",unknown:"Não foi possível consultar"};
const display=(n:number|null)=>n===null?"—":n.toLocaleString("pt-BR");

export function MarketplaceWorkspace({db,storeId}:{db:SupabaseClient;storeId:string}){
 const [refresh,setRefresh]=useState(0);
 const [result,setResult]=useState<MarketplaceSummary|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(false);
 useEffect(()=>{
   const controller=new AbortController();
   setLoading(true);setError(false);setResult(null);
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
 return <Stack gap={4} role="region" aria-label="Gerenciamento multicanal">
   <Panel title="Canais de venda" description="Gerencie seus anúncios e acompanhe a sincronização de produtos, estoque e pedidos em um só lugar."
     actions={<ActionButton variant="secondary" busy={loading} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16} aria-hidden="true"/>Atualizar</ActionButton>}>
     <InlineStatus tone="info">As integrações estão em preparação. Nenhum marketplace pode ser conectado ou receber anúncios antes da homologação.</InlineStatus>
     {loading&&<p role="status">Consultando registros da sua loja…</p>}
     {error&&<InlineStatus tone="danger">Não foi possível consultar os canais. Atualize para tentar novamente.</InlineStatus>}
     {!loading&&result?.storeId===storeId&&<DataTable label="Marketplaces e situação das conexões">
       <thead><tr><th scope="col">Marketplace</th><th scope="col">Disponibilidade</th><th scope="col">Conexão local</th>
         <th scope="col">Anúncios</th><th scope="col">Pendências</th><th scope="col">Revisão</th></tr></thead>
       <tbody>{result.channels.map(row=><tr key={row.channel}>
         <th scope="row"><span className="vt-cluster"><Store size={16} aria-hidden="true"/>{marketplaceLabels[row.channel]}</span></th>
         <td><StatusBadge tone="warning">Não homologado</StatusBadge></td>
         <td>{connectionText[row.localConnection]}</td>
         <td>{display(row.listings)}<small> · {display(row.activeListings)} ativos registrados</small></td>
         <td>{display(row.pendingJobs)}</td><td>{display(row.reviewJobs)}</td>
       </tr>)}</tbody>
     </DataTable>}
     <p>Somente registros de produção da sua loja. Dados de teste não aparecem aqui. Traço (—) indica informação indisponível, não zero.</p>
   </Panel>
   <Panel title="Como funciona" description="O estoque continua centralizado na Katáluu. As quantidades oferecidas pelos canais são projeções do estoque disponível.">
     <ol><li>Conecte e autorize sua conta quando o canal estiver liberado.</li>
       <li>Escolha os produtos e revise as variações, categorias e dados exigidos pelo canal.</li>
       <li>Acompanhe anúncios, pedidos e pendências de sincronização no painel.</li></ol>
     <InlineStatus tone="warning">As etapas acima descrevem a jornada planejada, ainda indisponível para uso comercial.</InlineStatus>
   </Panel>
 </Stack>;
}
