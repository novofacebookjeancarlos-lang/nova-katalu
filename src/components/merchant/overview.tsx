import {ProductThumbnail} from "../../ui/vitrina/product-thumbnail";
import {productPhoto} from "../../lib/product-photo";
import {publicStoreDomain,storeAddress} from "../../lib/host-routing";
import {Link} from "@tanstack/react-router";
import {ArrowRight,ArrowUpRight,CheckCircle2,Clock3,Package,Plus,ShoppingBag,Store,Tags} from "lucide-react";
import {money} from "../../lib/brand";
import type {Order} from "../../features/orders";
import type {Theme,SalesMode} from "../../lib/catalog";
import type {Category,MerchantProduct} from "./types";
import {SalesSpotlight} from "./sales-spotlight";
import {PageHeading,Metric,EmptyState,AnimatedNumber} from "../../ui/vitrina/dashboard";
import "./overview.css";
const date=new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",timeZone:"America/Sao_Paulo"});
export function Overview({products,orders,categories,slug,published,theme,salesMode}:{products:MerchantProduct[];orders:Order[];categories:Category[];slug:string;published:boolean;theme:Theme;salesMode:SalesMode}){
 const visible=products.filter(p=>p.visible),pending=orders.filter(o=>o.status==="requested"&&!o.confirmed_at),sold=orders.filter(o=>o.status==="paid"||(o.status==="requested"&&o.confirmed_at));
 const revenue=sold.reduce((n,o)=>n+o.total_cents,0);
 const essential=Boolean(theme.name?.trim()) && (salesMode==="storefront" || Boolean(theme.whatsapp?.trim()));
 const steps=[
  {label:"Informações essenciais",detail:"Nome, contato e forma de receber pedidos",done:essential,section:"configurar-loja",action:"Configurar"},
  {label:"Primeiro produto",detail:"Adicione foto, preço e estoque",done:visible.length>0,section:"produtos",action:"Cadastrar"},
  {label:"Publicar vitrine",detail:"Revise e publique quando estiver pronta",done:published,section:visible.length?"produtos":"configurar-loja",action:"Continuar"},
 ] as const;
 const completed=steps.filter(item=>item.done).length;
 const metrics=[{label:"Faturamento confirmado",value:<AnimatedNumber value={revenue} currency/>,detail:sold.length+" vendas realizadas",icon:<CheckCircle2 size={17}/>,section:"faturamento"},{label:"Pedidos recebidos",value:orders.length,detail:pending.length+" aguardando confirmação",icon:<ShoppingBag size={17}/>,section:"pedidos"},{label:"Produtos",value:products.length,detail:visible.length+" visíveis na vitrine",icon:<Package size={17}/>,section:"produtos"},{label:"Categorias",value:categories.length,detail:"Organização do catálogo",icon:<Tags size={17}/>,section:"categorias"}] as const;
 return <div className="merchant-dashboard-v3">
 <PageHeading title="Visão geral" description="Acompanhe a operação do seu catálogo em um só lugar." actions={<Link className="button" to="/painel" search={{secao:"produtos",novo:true}}><Plus size={17}/> Novo produto</Link>}/>
 {!published&&<section className="md-getting-started" aria-labelledby="md-getting-started-title">
  <header><div><span className="md-setup-kicker">PRIMEIROS PASSOS · {completed} DE 3</span>
   <h2 id="md-getting-started-title">Sua vitrine começa aqui</h2>
   <p>Configure no seu ritmo. Você pode pular uma etapa e voltar depois.</p></div>
   <Link to="/painel" search={{secao:"configurar-loja"}}>Abrir configuração <ArrowRight size={16}/></Link></header>
  <ol>{steps.map((item,index)=><li key={item.label} data-done={item.done}>
   <span aria-hidden="true">{item.done?<CheckCircle2 size={18}/>:index+1}</span>
   <div><strong>{item.label}</strong><small>{item.detail}</small></div>
   {!item.done&&<Link to="/painel" search={{secao:item.section}}>{item.action}<ArrowRight size={14}/></Link>}
  </li>)}</ol>
 </section>}
 <SalesSpotlight orders={orders}/>
 <div className="kd-metrics">{metrics.map(m=><Metric key={m.label} label={m.label} value={m.value} detail={m.detail} icon={m.icon} action={<Link to="/painel" search={{secao:m.section}}>Ver</Link>}/>)}</div>
 <div className="md-attention" data-tone={pending.length||!published?"warning":"success"}><span className="md-attention-icon">{pending.length||!published?<Clock3 size={21}/>:<CheckCircle2 size={21}/>}</span><div><strong>{!published?"Sua vitrine ainda não está publicada":pending.length?pending.length+" pedido(s) aguardando confirmação":"Tudo em dia com seus pedidos"}</strong><p>{!published?"Prepare os produtos para publicar seu catálogo.":pending.length?"Confirme as vendas realizadas para atualizar estoque e financeiro.":"Novos pedidos aparecerão automaticamente aqui."}</p></div><Link to="/painel" search={{secao:!published?"produtos":"pedidos"}}>{!published?"Preparar publicação":"Ver pedidos"}<ArrowRight size={16}/></Link></div>
 <div className="md-grid">
 <section className="kd-panel" aria-labelledby="recent-title"><header className="kd-panel-head"><div><h2 id="recent-title">Pedidos recentes</h2><p>Últimas movimentações registradas</p></div><Link to="/painel" search={{secao:"pedidos"}}>Todos os pedidos <ArrowRight size={15}/></Link></header>
 {orders.length?<div className="md-orders">{orders.slice(0,6).map(o=>{const done=o.status==="paid"||(o.status==="requested"&&o.confirmed_at),cancel=o.status==="canceled";return <div className="md-order" key={o.id}><span className="md-order-icon"><ShoppingBag size={17}/></span><div><strong>{o.buyer}</strong><small>{o.order_code?"#"+o.order_code+" · ":""}{date.format(new Date(o.created_at))}</small></div><strong>{money(o.total_cents)}</strong><span className="kd-status" data-tone={done?"success":cancel?"danger":"warning"}>{done?"Venda realizada":cancel?"Cancelado":"Pendente"}</span></div>})}</div>:<EmptyState title="Nenhum pedido recebido" description="Compartilhe sua vitrine para receber os primeiros pedidos."/>}</section>
 <section className="kd-panel" aria-labelledby="catalog-title"><header className="kd-panel-head"><div><h2 id="catalog-title">Minha vitrine</h2><p>{visible.length} produtos publicados</p></div><Store size={19} aria-hidden="true"/></header><div className="md-catalog"><span className="kd-status" data-tone={published?"success":"warning"}>{published?"Publicada":"Rascunho"}</span><div className="md-products">{visible.slice(0,3).map(p=><div key={p.id}><ProductThumbnail src={productPhoto(p)} size={43}/><strong>{p.name}</strong></div>)}</div>{!visible.length&&<p>Adicione produtos para começar a vender.</p>}<Link className="md-shortcut" to="/painel" search={{secao:"configuracao"}}>Personalizar vitrine<ArrowRight size={16}/></Link>{published&&<a className="md-shortcut" href={storeAddress(slug,import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim()||publicStoreDomain)} target="_blank" rel="noopener noreferrer">Abrir vitrine publicada<ArrowUpRight size={16}/></a>}</div></section>
 </div></div>;
}
