import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {RefreshCw,ArrowUpRight,PackagePlus} from "lucide-react";
import {ActionButton,InlineStatus,Panel,StatusBadge} from "../../ui/vitrina/primitives";
import {catalog,commercialError,state as commercialState} from "../commercial-ui/client";
import {money,shortDate,type CommercialOffer,type CommercialState} from "../commercial-ui/contracts";
import "../commercial-ui/commercial-ui.css";
/** Turbine always reads Adão's published catalog and signed access. No old addon invoices. */
export function UpgradeMarketplace({db}:{db:SupabaseClient;selected?:string}){
 const [offers,setOffers]=useState<CommercialOffer[]>([]),[rights,setRights]=useState<CommercialState|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[query,setQuery]=useState("");
 const reload=useCallback(async()=>{setLoading(true);setError("");try{
  const [items,access]=await Promise.all([catalog(db),commercialState(db)]);
  setOffers(items.filter(o=>o.kind!=="base"));setRights(access);
 }catch(e){setError(commercialError(e));}finally{setLoading(false);}},[db]);
 useEffect(()=>{void reload();},[reload]);
 const shown=offers.filter(o=>(o.name+" "+o.code).toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
 return <section className="commercial-account" aria-label="Turbine seu plano">
  <header className="commercial-account-head"><h1>Turbine seu plano</h1><p>Mais capacidade e ferramentas, com uma única mensalidade consolidada. Nenhum valor é cobrado nesta página sem a confirmação do contrato.</p></header>
  <div className="commercial-action-bar"><ActionButton variant="secondary" disabled={loading} onClick={()=>void reload()}><RefreshCw size={15}/> Atualizar</ActionButton><a className="vt-button" data-variant="secondary" href="/checkout">Ver meu plano <ArrowUpRight size={15}/></a></div>
  {loading&&<p className="vt-loading-block" role="status">Consultando recursos contratados…</p>}
  {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
  {!loading&&!error&&rights&&<>
   <div className="commercial-summary" aria-label="Resumo da assinatura">
    <div><span>Plano vigente</span><strong>{rights.mode==="catalog"?"Catálogo":rights.mode==="storefront"?"Loja virtual":"Não contratado"}</strong></div>
    <div><span>Mensalidade consolidada</span><strong>{typeof rights.monthlyTotalCents==="number"?money(rights.monthlyTotalCents):"A confirmar"}</strong></div>
    <div><span>Próximo vencimento</span><strong>{shortDate(rights.nextDueOn)}</strong></div>
   </div>
   <Panel title="Recursos e consumo" description="Os direitos são definidos pelo núcleo comercial, não pelas configurações desta tela.">
    <div className="commercial-summary"><div><span>Produtos</span><strong>{rights.productsUsed??"—"} / {rights.limits?.products??"—"}</strong></div>
     <div><span>Fotos por produto</span><strong>{rights.limits?.photos_per_product??"—"}</strong></div>
     <div><span>Serviços ativos</span><strong>{rights.services?.length??0}</strong></div></div>
    <div className="commercial-action-bar"><StatusBadge tone={rights.allowed?"success":"warning"}>{rights.allowed?"Contrato vigente":"Sem acesso comercial"}</StatusBadge></div>
   </Panel>
   <Panel title="Adicionais disponíveis" description="Os preços e a disponibilidade são publicados no Control. Um adicional sem preço não pode ser contratado.">
    <label className="vt-field">Buscar recurso<input type="search" placeholder="Produtos, fotos, domínio, Google Shopping, Bling…" value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <div className="commercial-turbine-grid">{shown.map(item=><article key={item.code} className="commercial-turbine-item">
      <header><h3>{item.name}</h3><StatusBadge tone={item.state==="available"?"success":"warning"}>{item.state==="available"?"Oferta publicada":"Aguardando Control"}</StatusBadge></header>
      <p>{item.kind==="expansion"?"Amplie os recursos contratados.":item.kind==="consumption"?"Serviço por consumo.":"Integração ou serviço para sua loja."}</p>
      <strong>{item.state==="available"&&item.monthlyUnitCents!==null?money(item.monthlyUnitCents)+" por unidade / mês":"Preço não configurado"}</strong>
      <ActionButton variant="secondary" disabled title="A compra exige cotação consolidada e detalhamento financeiro do servidor">Contratação em preparação</ActionButton>
     </article>)}</div>
     {!shown.length&&<p role="status">Nenhum recurso corresponde à sua busca.</p>}
   </Panel>
   <InlineStatus tone="info">A contratação e o cancelamento dos adicionais dependem do demonstrativo financeiro consolidado, com valores, itens, vencimento e alteração agendada emitidos pelo servidor. Essa integração ainda está sendo concluída; nenhuma cobrança será improvisada.</InlineStatus>
  </>}
 </section>;
}
