import {ArrowRight,Package,ClipboardCheck,Image,Link2,ShoppingBag,Video,Store,ChevronRight} from "lucide-react";
import {Link} from "@tanstack/react-router";
import {ActionButton,Card,Cluster,EmptyMessage,InlineStatus,Panel,Stack,StatGrid,StatusBadge} from "../../ui/vitrina/primitives";
import {WorkspaceDrawer} from "../../ui/vitrina/workspace-drawer";
import {marketplaceLabels,type MarketplaceSummaryRow} from "./merchant-summary";
import {basicRequirements,reviewProductBasics} from "./product-preparation";
import type {MerchantProduct} from "../../components/merchant/types";

const information={
 mercado_livre:{icon:Store,description:"Venda seus produtos no Mercado Livre.",requirements:"Você precisará de uma conta de vendedor no Mercado Livre."},
 shopee:{icon:ShoppingBag,description:"Ofereça seus produtos aos clientes da Shopee.",requirements:"Você precisará de uma conta de vendedor na Shopee."},
 tiktok_shop:{icon:Video,description:"Venda seus produtos pelo TikTok Shop.",requirements:"Você precisará de uma conta de vendedor no TikTok Shop."},
};
const count=(n:number|null)=>n===null?"Indisponível":n.toLocaleString("pt-BR");
const connectionText={none:"Nenhuma conta conectada",recorded_unverified:"Conexão ainda não confirmada",unknown:"Não foi possível consultar a conexão"};
const nextSteps=[
 {icon:Link2,title:"Conectar uma conta",description:"Quando o canal estiver disponível, entre na sua conta de vendedor e autorize a Katáluu. Não será necessário copiar chaves de acesso."},
 {icon:Package,title:"Escolher os produtos",description:"Selecione os itens da sua loja e confira as informações exigidas pelo canal, como categoria, fotos e variações."},
 {icon:ClipboardCheck,title:"Conferir e publicar",description:"Revise os dados antes de enviar. A publicação e a sincronização dependerão da confirmação do marketplace."},
];
export function MarketplaceSteps(){
 return <Stack gap={3}>{nextSteps.map(({icon:Icon,title,description},i)=><Cluster key={title} className="marketplace-step" gap={3}>
  <span className="marketplace-step-icon"><Icon size={20} aria-hidden="true"/></span>
  <Stack gap={1} className="marketplace-step-copy"><strong>{i+1}. {title}</strong><p>{description}</p></Stack>
 </Cluster>)}</Stack>;
}
export function MarketplaceChannelCard({row,onDetails}:{row:MarketplaceSummaryRow;onDetails:()=>void}){
 const {icon:Icon,description}=information[row.channel],label=marketplaceLabels[row.channel];
 return <Card className="marketplace-channel-card" aria-label={label}>
  <Stack gap={3}>
   <Cluster gap={3}><span className="marketplace-step-icon"><Icon size={22} aria-hidden="true"/></span><h3 translate="no">{label}</h3></Cluster>
   <p>{description}</p>
   <StatusBadge tone="neutral">Em preparação</StatusBadge>
   <p className="marketplace-connection-label">{connectionText[row.localConnection]}</p>
   {row.reviewJobs!==null&&row.reviewJobs>0&&<InlineStatus tone="warning">{count(row.reviewJobs)} registro(s) precisam de revisão.</InlineStatus>}
   <ActionButton type="button" variant="secondary" onClick={onDetails} aria-label={"Ver detalhes de "+label}>Ver detalhes <ChevronRight size={16} aria-hidden="true"/></ActionButton>
  </Stack>
 </Card>;
}
export function MarketplaceChannelDetails({row,onClose}:{row:MarketplaceSummaryRow;onClose:()=>void}){
 const label=marketplaceLabels[row.channel];
 return <WorkspaceDrawer title={label} description={information[row.channel].description} busy={false} onClose={onClose}>
  <Stack gap={4}>
   <InlineStatus tone="info">Ainda não é possível conectar esta conta. A liberação está sendo preparada pela Katáluu. Você não precisa configurar nada neste momento.</InlineStatus>
   <Panel title="Sua conta"><p>{connectionText[row.localConnection]}.</p><p>{information[row.channel].requirements}</p></Panel>
   <Panel title="Como será a conexão"><MarketplaceSteps/></Panel>
   <Panel title="Registros da sua loja" description="Estes números são registros internos de produção, não uma confirmação do canal.">
    <dl className="marketplace-details">
     {([["Anúncios registrados",row.listings],["Anúncios registrados como ativos",row.activeListings],["Atualizações pendentes",row.pendingJobs],["Registros para revisão",row.reviewJobs]] as const).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{count(value)}</dd></div>)}
    </dl>
   </Panel>
   <ActionButton type="button" onClick={onClose}>Entendi</ActionButton>
  </Stack>
 </WorkspaceDrawer>;
}
export function ProductPreparation({products}:{products:readonly MerchantProduct[]|null}){
 const summary=products===null?null:reviewProductBasics(products);
 return <Panel title="Prepare seus produtos" description="Aproveite para revisar as informações da sua loja. Você poderá usá-las quando os canais forem liberados.">
  {summary===null?<InlineStatus tone="info">As informações dos produtos ainda não estão disponíveis. Confira a lista de produtos.</InlineStatus>:summary.total===0?
   <EmptyMessage title="Nenhum produto visível na loja" description="Cadastre seus produtos e deixe-os visíveis para iniciar a preparação."/>:
   <Stack gap={3}>
    <StatGrid>
     <div className="vt-kpi"><span>Produtos visíveis</span><strong>{count(summary.total)}</strong></div>
     <div className="vt-kpi"><span>Sem pendências básicas</span><strong>{count(summary.withoutBasicIssues)}</strong></div>
     <div className="vt-kpi"><span>Para revisar</span><strong>{count(summary.pending.length)}</strong></div>
    </StatGrid>
    {summary.pending.length>0?<Stack gap={2}><strong>O que precisa de atenção</strong>
     {summary.pending.slice(0,5).map(row=><Cluster gap={2} key={row.id} className="marketplace-product-row">
      <Image size={18} aria-hidden="true"/><Stack gap={1} className="marketplace-step-copy"><strong>{row.name}</strong>
       <p>{row.missing.map(id=>basicRequirements.find(item=>item.id===id)!.label).join(", ")}</p></Stack>
     </Cluster>)}
     {summary.pending.length>5&&<p>Mais {count(summary.pending.length-5)} produto(s) para revisar na sua lista.</p>}
    </Stack>:<InlineStatus tone="success">Os produtos visíveis passaram pela conferência básica.</InlineStatus>}
   </Stack>}
  <p>Esta é uma conferência inicial, não uma aprovação de anúncio. Cada marketplace tem regras próprias.</p>
  <Cluster><Link to="/painel" search={{secao:"produtos"}} className="vt-button" data-variant="primary">Revisar meus produtos <ArrowRight size={16} aria-hidden="true"/></Link>
   <Link to="/painel" search={{secao:"estoque"}} className="vt-button" data-variant="secondary">Conferir estoque</Link></Cluster>
 </Panel>;
}
