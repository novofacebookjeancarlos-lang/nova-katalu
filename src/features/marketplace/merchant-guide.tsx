import {ArrowRight,Package,ClipboardCheck,Link2,ShoppingBag,Video,Store,ChevronRight} from "lucide-react";
import {Link} from "@tanstack/react-router";
import {Button as ActionButton,Card as Panel,InlineNotice as InlineStatus,Badge as StatusBadge,Dialog,State,Stack} from "../../ui";
import {WorkspaceActions as Cluster} from "../../ui/patterns/layout";
import {marketplaceLabels,type MarketplaceSummaryRow} from "./merchant-summary";
import {basicRequirements,reviewProductBasics} from "./product-preparation";
import type {MerchantProduct} from "../../components/merchant/types";

const information={
 mercado_livre:{icon:Store,description:"Venda seus produtos no Mercado Livre.",requirements:"Você precisará de uma conta de vendedor no Mercado Livre."},
 shopee:{icon:ShoppingBag,description:"Ofereça seus produtos aos clientes da Shopee.",requirements:"Você precisará de uma conta de vendedor na Shopee."},
 tiktok_shop:{icon:Video,description:"Venda seus produtos pelo TikTok Shop.",requirements:"Você precisará de uma conta de vendedor no TikTok Shop."},
};
const count=(n:number|null)=>n===null?"Indisponível":n.toLocaleString("pt-BR");
const connectionText={none:"Você ainda não conectou uma conta",recorded_unverified:"Sua conexão ainda precisa ser confirmada",unknown:"Não foi possível consultar a conexão"};
const nextSteps=[
 {icon:Link2,title:"Conecte sua conta",description:"Entre na sua conta de vendedor e autorize a Katáluu quando a integração estiver disponível."},
 {icon:Package,title:"Escolha o que vender",description:"Selecione os produtos da sua loja e complete as informações solicitadas pelo canal."},
 {icon:ClipboardCheck,title:"Confira e envie seus anúncios",description:"Revise os produtos antes de enviar. Você poderá acompanhar a aprovação pelo canal de venda."},
];
export function MarketplaceSteps(){
 return <Stack>{nextSteps.map(({icon:Icon,title,description},i)=><div className="pt-stack" key={title}>
  <Cluster><Icon size={20} aria-hidden="true"/><strong>{i+1}. {title}</strong></Cluster>
  <p>{description}</p>
 </div>)}</Stack>;
}
export function MarketplaceChannelCard({row,onDetails}:{row:MarketplaceSummaryRow;onDetails:(trigger:HTMLButtonElement)=>void}){
 const {icon:Icon,description}=information[row.channel],label=marketplaceLabels[row.channel];
 return <Panel>
  <Stack>
   <Cluster><Icon size={22} aria-hidden="true"/><h3 translate="no">{label}</h3></Cluster>
   <Cluster><StatusBadge tone="neutral">Em breve</StatusBadge></Cluster>
   <p>{description}</p>
  </Stack>
  <p>{connectionText[row.localConnection]}</p>
  {row.reviewJobs!==null&&row.reviewJobs>0&&<InlineStatus tone="warning">Há informações que precisam ser conferidas. Nenhuma ação sua é necessária agora.</InlineStatus>}
  <ActionButton type="button" variant="secondary" onClick={event=>onDetails(event.currentTarget)} aria-label={"Ver detalhes de "+label}>Ver detalhes <ChevronRight size={16} aria-hidden="true"/></ActionButton>
 </Panel>;
}
export function MarketplaceChannelDetails({row,onClose,returnFocus}:{row:MarketplaceSummaryRow;onClose:()=>void;returnFocus:HTMLButtonElement|null}){
 const label=marketplaceLabels[row.channel];
 return <Dialog open title={label} description={information[row.channel].description} variant="sheet" onClose={onClose} returnFocus={returnFocus}>
  <Stack>
   <InlineStatus tone="info">Ainda não é possível conectar esta conta. A liberação está sendo preparada pela Katáluu. Você não precisa configurar nada neste momento.</InlineStatus>
   <Panel title="Sua conta"><p>{connectionText[row.localConnection]}.</p><p>{information[row.channel].requirements}</p></Panel>
   <Panel title="Como será a conexão"><MarketplaceSteps/></Panel>
   <ChannelActivity row={row}/>
   <ActionButton type="button" onClick={onClose}>Entendi</ActionButton>
  </Stack>
 </Dialog>;
}
function ChannelActivity({row}:{row:MarketplaceSummaryRow}){
 const values=[row.listings,row.activeListings,row.pendingJobs,row.reviewJobs];
 return <Panel title="Seus anúncios">
  {values.some(value=>value===null)?<InlineStatus tone="info">Não foi possível conferir os anúncios agora. Volte à tela e clique em Atualizar para tentar novamente.</InlineStatus>:values.every(value=>value===0)?
   <State kind="empty" title="Nenhum anúncio cadastrado" description="Quando este canal estiver disponível, você poderá enviar os produtos da sua loja por aqui."/>:
   <Stack>
    <div className="pt-account-summary">
     {([["Anúncios cadastrados",row.listings],["Marcados como ativos",row.activeListings],["Atualizações a conferir",row.pendingJobs],["Precisam de atenção",row.reviewJobs]] as const).map(([label,value])=><div key={label} className="pt-account-metric"><span>{label}</span><strong>{count(value)}</strong></div>)}
    </div>
    <p>Esses dados foram salvos na Katáluu. A situação atual dos anúncios ainda não foi confirmada pelo canal de venda.</p>
   </Stack>}
 </Panel>;
}
export function ProductPreparation({products}:{products:readonly MerchantProduct[]|null}){
 const summary=products===null?null:reviewProductBasics(products);
 return <Panel title="Prepare seus produtos" description="Você já pode deixar seu catálogo organizado para vender em outros canais.">
  {summary===null?<InlineStatus tone="info">Não foi possível conferir seus produtos aqui. Abra a lista de produtos para revisar as informações.</InlineStatus>:summary.total===0?
   <State kind="empty" title="Nenhum produto visível na loja" description="Cadastre um produto ou deixe um produto existente visível na sua loja."/>:
   <Stack>
    <div className="pt-account-summary">
     <div className="pt-account-metric"><span>Produtos visíveis</span><strong>{count(summary.total)}</strong></div>
     <div className="pt-account-metric"><span>Com informações básicas</span><strong>{count(summary.withoutBasicIssues)}</strong></div>
     <div className="pt-account-metric"><span>Produtos para revisar</span><strong>{count(summary.pending.length)}</strong></div>
    </div>
    {summary.pending.length>0?<Stack><strong>O que você precisa completar</strong>
     {summary.pending.slice(0,5).map(row=><div className="pt-stack" key={row.id}>
      <strong>{row.name}</strong>
      <ul>{row.missing.map(id=><li key={id}>{basicRequirements.find(item=>item.id===id)!.label}</li>)}</ul>
     </div>)}
     {summary.pending.length>5&&<p>Há mais {count(summary.pending.length-5)} produtos para revisar na sua lista.</p>}
    </Stack>:<InlineStatus tone="success">As informações básicas dos seus produtos visíveis estão preenchidas.</InlineStatus>}
   </Stack>}
  <p>Cada canal de venda tem suas próprias regras. Esta revisão não significa que seus anúncios já foram aprovados.</p>
  <Cluster><Link to="/painel" search={{secao:"produtos"}} className="ui-button" data-variant="primary">Revisar meus produtos <ArrowRight size={16} aria-hidden="true"/></Link>
   <Link to="/painel" search={{secao:"estoque"}} className="ui-button" data-variant="secondary">Conferir estoque</Link></Cluster>
 </Panel>;
}
