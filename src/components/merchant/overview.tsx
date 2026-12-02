import { publicStoreDomain, storeAddress } from "../../lib/host-routing";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, CheckCircle2, Clock3, Package, Plus, ShoppingBag, Store } from "lucide-react";
import { money } from "../../lib/brand";
import type { Order } from "../../features/orders";
import type { Category, MerchantProduct } from "./types";
import "./overview.css";

const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });

export function Overview({ products, orders, slug, published }: {
  products: MerchantProduct[]; orders: Order[]; slug: string; published: boolean;
}) {
  const active = products.filter(product => product.visible);
  const awaiting = orders.filter(order => order.status === "requested" && !order.confirmed_at);
  const completed = orders.filter(order => order.status === "paid" || (order.status === "requested" && order.confirmed_at));
  const revenue = completed.reduce((total, order) => total + order.total_cents, 0);
  const latest = orders.slice(0, 6);
  const metrics = [
    { label: "Pedidos recebidos", value: String(orders.length), icon: ShoppingBag, section: "pedidos" },
    { label: "A confirmar", value: String(awaiting.length), icon: Clock3, section: "pedidos" },
    { label: "Vendas confirmadas", value: money(revenue), icon: CheckCircle2, section: "faturamento" },
    { label: "Produtos publicados", value: String(active.length), icon: Package, section: "produtos" },
  ] as const;

  return <div className="merchant-home">
    <header className="merchant-home-intro">
      <div><span className="merchant-home-kicker">Seu espaço de trabalho</span><h1>Visão geral</h1><p>O que precisa da sua atenção hoje, em um só lugar.</p></div>
      <Link className="button" to="/painel" search={{ secao: "produtos", novo: true }}><Plus size={18} aria-hidden="true" /> Novo produto</Link>
    </header>
    {!published && <div className="merchant-home-alert"><strong>Sua vitrine ainda não está publicada.</strong>
      <Link to="/painel" search={{ secao: "produtos" }}>Preparar publicação <ArrowRight size={16} aria-hidden="true" /></Link></div>}
    <div className="merchant-home-metrics" aria-label="Indicadores da loja">
      {metrics.map(({ label, value, icon: Icon, section }) => <Link to="/painel" search={{ secao: section }} key={label}>
        <span className="merchant-home-metric-icon"><Icon size={19} aria-hidden="true" /></span>
        <span className="merchant-home-metric-label">{label}</span>
        <strong>{value}</strong>
        <ArrowUpRight size={17} aria-hidden="true" className="merchant-home-metric-arrow" />
      </Link>)}
    </div>
    <div className="merchant-home-alert" role="status">
      {awaiting.length > 0 ? <><span><Clock3 size={19} aria-hidden="true" /> <strong>{awaiting.length} {awaiting.length === 1 ? "pedido precisa" : "pedidos precisam"} de confirmação</strong></span><Link to="/painel" search={{ secao: "pedidos" }}>Conferir pedidos <ArrowRight size={16} aria-hidden="true" /></Link></> :
        <><span><CheckCircle2 size={19} aria-hidden="true" /><strong>Nenhum pedido aguardando confirmação</strong></span><span className="merchant-home-alert-note">Sua fila de pedidos está em dia.</span></>}
    </div>
    <div className="merchant-home-grid">
      <section aria-labelledby="recent-title" className="merchant-home-orders">
        <header><h2 id="recent-title">Pedidos recentes</h2><Link to="/painel" search={{ secao: "pedidos" }}>Ver pedidos <ArrowRight size={15} aria-hidden="true" /></Link></header>
        {orders.length > 0 ? <ul>{latest.map(order => {
          const status = order.status === "paid" || (order.status === "requested" && order.confirmed_at) ? (order.channel==="whatsapp"?"Venda realizada":"Confirmado") :
            order.status === "requested" ? "Pendente" : order.status === "canceled" ? (order.channel==="whatsapp"?"Venda não realizada":"Cancelado") : "Aguardando pagamento";
          return <li key={order.id}><div className="merchant-home-order-buyer"><strong>{order.buyer}</strong><time dateTime={order.created_at}>{date.format(new Date(order.created_at))}</time></div>
            <strong className="merchant-home-order-total">{money(order.total_cents)}</strong><span className="merchant-home-status" data-status={status}>{status}</span></li>;
        })}</ul> : <div className="merchant-home-empty"><ShoppingBag size={24} aria-hidden="true" /><p>Nenhum pedido recebido ainda.</p></div>}
      </section>
      <section aria-labelledby="catalog-title" className="merchant-home-catalog">
        <header><div><h2 id="catalog-title">Sua vitrine</h2><p>{active.length} {active.length === 1 ? "produto visível" : "produtos visíveis"} para seus clientes</p></div><Store size={19} aria-hidden="true" /></header>
        <ul>{active.slice(0, 3).map(product => <li key={product.id}>
          {product.photos[0] ? <img src={product.photos[0]} alt="" /> : <Package size={18} aria-hidden="true" />}
          <span>{product.name}</span>
        </li>)}</ul>
        {active.length === 0 && <p>Nenhum produto publicado. Comece adicionando seu primeiro item.</p>}
        <div className="merchant-home-catalog-links"><Link to="/painel" search={{ secao: "configuracao" }}>Personalizar vitrine <ArrowRight size={15} aria-hidden="true" /></Link>
        {published && <a href={storeAddress(slug, import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain)} target="_blank" rel="noopener noreferrer">Ver vitrine publicada <ArrowUpRight size={15} aria-hidden="true" /></a>}</div>
      </section>
    </div>
  </div>;
}
