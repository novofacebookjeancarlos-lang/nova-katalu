import {ProductThumbnail} from "../../ui/vitrina/product-thumbnail";
import {publicStoreDomain,storeAddress} from "../../lib/host-routing";
import {Link} from "@tanstack/react-router";
import {ArrowRight,ArrowUpRight,CheckCircle2,Clock3,Package,Plus,ShoppingBag,Store,Tags} from "lucide-react";
import {money} from "../../lib/brand";
import type {MerchantOverview} from "./use-merchant-overview";
import {SalesSpotlight} from "./sales-spotlight";
import {PageHeading,Metric,EmptyState,AnimatedNumber} from "../../ui/vitrina/dashboard";
import "./overview.css";
const date=new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",timeZone:"America/Sao_Paulo"});
export function Overview({summary,slug,published}:{summary:MerchantOverview;slug:string;published:boolean}){
 const { pending, sold, revenue, orders, products, visible, categories, daily, recent, featured } = summary;
 const metrics=[{label:"Faturamento confirmado",value:<AnimatedNumber value={revenue} currency/>,detail:sold+" vendas realizadas",icon:<CheckCircle2 size={17}/>,section:"faturamento"},{label:"Pedidos recebidos",value:orders,detail:pending+" aguardando confirmação",icon:<ShoppingBag size={17}/>,section:"pedidos"},{label:"Produtos",value:products,detail:visible+" visíveis na vitrine",icon:<Package size={17}/>,section:"produtos"},{label:"Categorias",value:categories,detail:"Organização do catálogo",icon:<Tags size={17}/>,section:"categorias"}] as const;
 return <div className="merchant-dashboard-v3">
 <PageHeading title="Visão geral" description="Acompanhe a operação do seu catálogo em um só lugar." actions={<Link className="button" to="/painel" search={{secao:"produtos",novo:true}}><Plus size={17}/> Novo produto</Link>}/>
 <SalesSpotlight daily={daily} hasConfirmedSale={sold > 0}/>
 <div className="kd-metrics">{metrics.map(m=><Metric key={m.label} label={m.label} value={m.value} detail={m.detail} icon={m.icon} action={<Link to="/painel" search={{secao:m.section}}>Ver</Link>}/>)}</div>
 <div className="md-attention" data-tone={pending||!published?"warning":"success"}><span className="md-attention-icon">{pending||!published?<Clock3 size={21}/>:<CheckCircle2 size={21}/>}</span><div><strong>{!published?"Sua vitrine ainda não está publicada":pending?pending+" pedido(s) aguardando confirmação":"Tudo em dia com seus pedidos"}</strong><p>{!published?"Prepare os produtos para publicar seu catálogo.":pending?"Confirme as vendas realizadas para atualizar estoque e financeiro.":"Novos pedidos aparecerão automaticamente aqui."}</p></div><Link to="/painel" search={{secao:!published?"produtos":"pedidos"}}>{!published?"Preparar publicação":"Ver pedidos"}<ArrowRight size={16}/></Link></div>
 <div className="md-grid">
 <section className="kd-panel" aria-labelledby="recent-title"><header className="kd-panel-head"><div><h2 id="recent-title">Pedidos recentes</h2><p>Últimas movimentações registradas</p></div><Link to="/painel" search={{secao:"pedidos"}}>Todos os pedidos <ArrowRight size={15}/></Link></header>
 {recent.length?<div className="md-orders">{recent.map(o=>{const done=o.status==="paid"||(o.status==="requested"&&o.confirmed_at),cancel=o.status==="canceled";return <div className="md-order" key={o.id}><span className="md-order-icon"><ShoppingBag size={17}/></span><div><strong>{o.buyer}</strong><small>{o.order_code?"#"+o.order_code+" · ":""}{date.format(new Date(o.created_at))}</small></div><strong>{money(o.total_cents)}</strong><span className="kd-status" data-tone={done?"success":cancel?"danger":"warning"}>{done?"Venda realizada":cancel?"Cancelado":"Pendente"}</span></div>})}</div>:<EmptyState title="Nenhum pedido recebido" description="Compartilhe sua vitrine para receber os primeiros pedidos."/>}</section>
 <section className="kd-panel" aria-labelledby="catalog-title"><header className="kd-panel-head"><div><h2 id="catalog-title">Minha vitrine</h2><p>{visible} produtos publicados</p></div><Store size={19} aria-hidden="true"/></header><div className="md-catalog"><span className="kd-status" data-tone={published?"success":"warning"}>{published?"Publicada":"Rascunho"}</span><div className="md-products">{featured.map(p=><div key={p.id}><ProductThumbnail src={p.photo} size={43}/><strong>{p.name}</strong></div>)}</div>{!visible&&<p>Adicione produtos para começar a vender.</p>}<Link className="md-shortcut" to="/painel" search={{secao:"configuracao"}}>Personalizar vitrine<ArrowRight size={16}/></Link>{published&&<a className="md-shortcut" href={storeAddress(slug,import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim()||publicStoreDomain)} target="_blank" rel="noopener noreferrer">Abrir vitrine publicada<ArrowUpRight size={16}/></a>}</div></section>
 </div></div>;
}
