import {Link} from "@tanstack/react-router";
import {ArrowRight,ArrowUpRight,CheckCircle2,Clock3,Package,Plus,ShoppingBag,Store,Tags} from "lucide-react";
import {publicStoreDomain,storeAddress} from "../../lib/host-routing";
import {money} from "../../lib/brand";
import {ProductPhotoContent} from "../../ui/vitrina/product-thumbnail";
import {UiIsland,CountValue,DashboardHero,DashboardPanel,DashboardRows,DashboardRow,Badge,State,Skeleton,Button,Notice} from "../../ui";
import type {MerchantOverview} from "./use-merchant-overview";
import {SalesSpotlight} from "./sales-spotlight";
const date=new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",timeZone:"America/Sao_Paulo"});
const number=(n:number)=>n.toLocaleString("pt-BR");
export function OverviewLoading(){return <UiIsland><div className="sc-dashboard"><DashboardPanel title="Carregando visão geral"><Skeleton/></DashboardPanel><div className="sc-dashboard-grid"><DashboardPanel title="Faturamento"><Skeleton/></DashboardPanel><DashboardPanel title="Pedidos"><Skeleton/></DashboardPanel></div></div></UiIsland>;}
export function OverviewError({retry}:{retry:()=>void}){return <UiIsland><DashboardPanel title="Visão geral"><State kind="error" title="Não foi possível carregar a visão geral" description="Tente novamente para consultar os dados da sua loja." action={<Button onClick={retry}>Tentar novamente</Button>}/></DashboardPanel></UiIsland>;}
export function Overview({summary,slug,published,storeName}:{summary:MerchantOverview;slug:string;published:boolean;storeName?:string}){
 const {pending,sold,revenue,orders,products,visible,categories,daily,recent,featured}=summary;
 const entries=[{label:"Faturamento confirmado",value:revenue,format:money,detail:sold+" vendas realizadas",Icon:CheckCircle2,section:"faturamento"},{label:"Pedidos recebidos",value:orders,format:number,detail:pending+" aguardando confirmação",Icon:ShoppingBag,section:"pedidos"},{label:"Produtos",value:products,format:number,detail:visible+" visíveis na vitrine",Icon:Package,section:"produtos"},{label:"Categorias",value:categories,format:number,detail:"Organização do catálogo",Icon:Tags,section:"categorias"}] as const;
 return <UiIsland><div className="sc-dashboard">
 <DashboardHero title={storeName?"Visão geral · "+storeName:"Visão geral"} description="Acompanhe a operação da sua loja." action={<Link className="pt-dashboard-action" to="/painel" search={{secao:"produtos",novo:true}}><Plus size={16} aria-hidden="true"/>Novo produto</Link>} metrics={entries.map(m=>({label:m.label,value:<CountValue value={m.value} format={m.format}/>,detail:m.detail,icon:<m.Icon className="pt-metric-icon" aria-hidden="true"/>,action:<Link className="pt-metric-link" to="/painel" search={{secao:m.section}} aria-label={"Ver "+m.label}>Ver <ArrowUpRight size={14} aria-hidden="true"/></Link>}))}/>
 <div className="sc-dashboard-grid">
 <SalesSpotlight daily={daily} hasConfirmedSale={sold>0}/>
 <div className="sc-dashboard-stack">
 <DashboardPanel title="Situação da operação" description="Acompanhe a publicação e os pedidos">
 <Notice tone={pending||!published?"warning":"success"} title={!published?"Sua vitrine ainda não está publicada":pending?pending+" pedido(s) aguardando confirmação":"Tudo em dia com seus pedidos"}>{!published?"Prepare os produtos para publicar seu catálogo.":pending?"Confirme as vendas realizadas para atualizar estoque e financeiro.":"Novos pedidos aparecerão automaticamente aqui."}</Notice>
 <Link className="pt-dashboard-link" to="/painel" search={{secao:!published?"produtos":"pedidos"}}>{!published?"Preparar publicação":"Ver pedidos"}<ArrowRight size={16} aria-hidden="true"/></Link>
 </DashboardPanel>
 <DashboardPanel title="Minha vitrine" description={visible+" produtos publicados"} action={<Badge tone={published?"success":"warning"}>{published?"Publicada":"Rascunho"}</Badge>}>
 <DashboardRows>{featured.map(p=><DashboardRow key={p.id} title={p.name} icon={<ProductPhotoContent src={p.photo}/>}/>)}</DashboardRows>
 {!visible&&<State kind="empty" title="Adicione seus produtos" description="Prepare seu catálogo para começar a vender."/>}
 <Link className="pt-dashboard-link" to="/painel" search={{secao:"configuracao"}}>Personalizar vitrine<ArrowRight size={16} aria-hidden="true"/></Link>
 {published&&<a className="pt-dashboard-link" href={storeAddress(slug,import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim()||publicStoreDomain)} target="_blank" rel="noopener noreferrer">Abrir vitrine publicada<ArrowUpRight size={16} aria-hidden="true"/></a>}
 </DashboardPanel></div>
 </div>
 <div className="sc-dashboard-grid">
 <DashboardPanel title="Pedidos recentes" description="Últimas movimentações registradas" action={<Link className="pt-dashboard-link" to="/painel" search={{secao:"pedidos"}}>Todos os pedidos<ArrowUpRight size={15} aria-hidden="true"/></Link>}>
 {recent.length?<DashboardRows>{recent.map(o=>{const done=o.status==="paid"||(o.status==="requested"&&o.confirmed_at),cancel=o.status==="canceled";return <DashboardRow key={o.id} icon={<ShoppingBag size={18} aria-hidden="true"/>} title={o.buyer} description={(o.order_code?"#"+o.order_code+" · ":"")+date.format(new Date(o.created_at))} value={money(o.total_cents)} status={<Badge tone={done?"success":cancel?"danger":"warning"}>{done?"Venda realizada":cancel?"Cancelado":"Pendente"}</Badge>}/>})}</DashboardRows>:<State kind="empty" title="Nenhum pedido recebido" description="Compartilhe sua vitrine para receber os primeiros pedidos."/>}
 </DashboardPanel>
 <DashboardPanel title="Catálogo" description="Indicadores do cadastro atual"><DashboardRows><DashboardRow icon={<Package size={18} aria-hidden="true"/>} title="Produtos cadastrados" value={number(products)}/><DashboardRow icon={<Store size={18} aria-hidden="true"/>} title="Produtos visíveis" value={number(visible)}/><DashboardRow icon={<Tags size={18} aria-hidden="true"/>} title="Categorias" value={number(categories)}/></DashboardRows><Link className="pt-dashboard-link" to="/painel" search={{secao:"produtos"}}>Gerenciar produtos<ArrowUpRight size={15} aria-hidden="true"/></Link></DashboardPanel>
 </div>
 </div></UiIsland>;
}
