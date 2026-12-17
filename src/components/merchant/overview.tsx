import {Link} from "@tanstack/react-router";
import {ArrowRight,ArrowUpRight,CheckCircle2,Package,Plus,ShoppingBag,Tags} from "lucide-react";
import {publicStoreDomain,storeAddress} from "../../lib/host-routing";
import {money} from "../../lib/brand";
import {ResilientImage} from "../../features/storefront/shared/resilient-image";
import {UiIsland,CountValue,DashboardHero,DashboardPanel,DashboardRows,DashboardRow,Badge,State,Skeleton,Button,Notice,OrderProgress,CatalogBars} from "../../ui";
import type {MerchantOverview} from "./use-merchant-overview";
import {SalesSpotlight} from "./sales-spotlight";
const date=new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",timeZone:"America/Sao_Paulo"});
const number=(n:number)=>n.toLocaleString("pt-BR");
export function OverviewLoading(){return <UiIsland><div className="sc-dashboard" role="status" aria-label="Carregando os dados da sua loja" aria-busy="true"><section className="pt-dashboard-hero"><div className="pt-dashboard-copy"><h1 className="pt-dashboard-title">Visão geral</h1></div><div className="pt-dashboard-metrics">{Array.from({length:4},(_,i)=><div key={i} className="pt-dashboard-metric" data-skeleton><Skeleton/></div>)}</div></section><div className="sc-dashboard-grid"><section className="pt-dashboard-panel" data-skeleton><Skeleton/></section><div className="sc-dashboard-stack"><DashboardPanel title="Situação da operação"><Skeleton/></DashboardPanel><DashboardPanel title="Minha vitrine"><Skeleton/></DashboardPanel></div></div><div className="sc-dashboard-grid"><DashboardPanel title="Pedidos recentes"><Skeleton/></DashboardPanel><DashboardPanel title="Catálogo"><Skeleton/></DashboardPanel></div></div></UiIsland>;}
export function OverviewError({retry}:{retry:()=>void}){return <UiIsland><DashboardPanel title="Visão geral"><State kind="error" title="Não foi possível carregar a visão geral" description="Tente novamente para consultar os dados da sua loja." action={<Button onClick={retry}>Tentar novamente</Button>}/></DashboardPanel></UiIsland>;}
export function Overview({summary,slug,published,storeName}:{summary:MerchantOverview;slug:string;published:boolean;storeName?:string}){
 const {pending,sold,revenue,orders,products,visible,categories,daily,recent,featured}=summary;
 const entries=[{label:"Faturamento confirmado",value:revenue,format:money,detail:sold+" vendas realizadas",Icon:CheckCircle2,section:"faturamento"},{label:"Pedidos recebidos",value:orders,format:number,detail:pending+" aguardando confirmação",Icon:ShoppingBag,section:"pedidos"},{label:"Produtos",value:products,format:number,detail:visible+" visíveis na vitrine",Icon:Package,section:"produtos"},{label:"Categorias",value:categories,format:number,detail:"Organização do catálogo",Icon:Tags,section:"categorias"}] as const;
 return <UiIsland><div className="sc-dashboard">
 <DashboardHero title="Visão geral" description={storeName?storeName+" · Acompanhe sua operação.":"Acompanhe a operação da sua loja."} action={<Link className="pt-dashboard-action" to="/painel" search={{secao:"produtos",novo:true}}><Plus size={16} aria-hidden="true"/>Novo produto</Link>} metrics={entries.map(m=>({label:m.label,value:<CountValue value={m.value} format={m.format}/>,detail:m.detail,icon:<m.Icon className="pt-metric-icon" aria-hidden="true"/>,action:content=><Link key={m.section} className="pt-dashboard-metric" data-metric={m.section==="faturamento"?"currency":undefined} to="/painel" search={{secao:m.section}}>{content}</Link>}))}/>
 <div className="sc-dashboard-grid">
 <SalesSpotlight daily={daily} hasConfirmedSale={sold>0}/>
 <div className="sc-dashboard-stack">
 <DashboardPanel title="Situação da operação" description="Acompanhe a publicação e os pedidos"><OrderProgress sold={sold} pending={pending} orders={orders}/>
 <Notice tone={pending||!published?"warning":"success"} title={!published?"Sua vitrine ainda não está publicada":pending?pending+" pedido(s) aguardando confirmação":"Tudo em dia com seus pedidos"}>{!published?"Prepare os produtos para publicar seu catálogo.":pending?"Confirme as vendas realizadas para atualizar estoque e financeiro.":"Novos pedidos aparecerão automaticamente aqui."}</Notice>
 <Link className="pt-dashboard-link" to="/painel" search={{secao:!published?"produtos":"pedidos"}}>{!published?"Preparar publicação":"Ver pedidos"}<ArrowRight size={16} aria-hidden="true"/></Link>
 </DashboardPanel>
 <DashboardPanel title="Minha vitrine" description={visible+" produtos publicados"} action={<Badge tone={published?"success":"warning"}>{published?"Publicada":"Rascunho"}</Badge>}>
 <DashboardRows>{featured.map(p=><DashboardRow key={p.id} title={p.name} icon={<ResilientImage sources={p.photo?[p.photo]:[]} alt="" loading="lazy" decoding="async" fallback={<Package size={18} aria-hidden="true"/>}/>}/>)}</DashboardRows>
 {!visible&&<State kind="empty" title="Adicione seus produtos" description="Prepare seu catálogo para começar a vender."/>}
 <Link className="pt-dashboard-link" to="/painel" search={{secao:"configuracao"}}>Personalizar vitrine<ArrowRight size={16} aria-hidden="true"/></Link>
 {published&&<a className="pt-dashboard-link" href={storeAddress(slug,import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim()||publicStoreDomain)} target="_blank" rel="noopener noreferrer">Abrir vitrine publicada<ArrowUpRight size={16} aria-hidden="true"/></a>}
 </DashboardPanel></div>
 </div>
 <div className="sc-dashboard-grid">
 <DashboardPanel title="Pedidos recentes" description="Últimas movimentações registradas" action={<Link className="pt-dashboard-link" to="/painel" search={{secao:"pedidos"}}>Todos os pedidos<ArrowUpRight size={15} aria-hidden="true"/></Link>}>
 {recent.length?<DashboardRows>{recent.map(o=>{const done=o.status==="paid"||(o.status==="requested"&&o.confirmed_at),cancel=o.status==="canceled";return <DashboardRow key={o.id} icon={<ShoppingBag size={18} aria-hidden="true"/>} title={o.buyer} description={(o.order_code?"#"+o.order_code+" · ":"")+date.format(new Date(o.created_at))} value={money(o.total_cents)} status={<Badge tone={done?"success":cancel?"danger":"warning"}>{done?"Venda realizada":cancel?"Cancelado":"Pendente"}</Badge>}/>})}</DashboardRows>:<State kind="empty" title="Nenhum pedido recebido" description="Compartilhe sua vitrine para receber os primeiros pedidos."/>}
 </DashboardPanel>
 <DashboardPanel title="Catálogo" description="Indicadores do cadastro atual"><CatalogBars items={[{label:"Produtos cadastrados",value:products},{label:"Produtos visíveis",value:visible},{label:"Categorias",value:categories}]}/><Link className="pt-dashboard-link" to="/painel" search={{secao:"produtos"}}>Gerenciar produtos<ArrowUpRight size={15} aria-hidden="true"/></Link></DashboardPanel>
 </div>
 </div></UiIsland>;
}
