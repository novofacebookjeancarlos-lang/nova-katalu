import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Package, Plus, ShoppingBag, Store, Tags } from "lucide-react";
import { money } from "../../lib/brand";
import type { Order } from "../../features/orders";
import type { Category, MerchantProduct } from "./types";
import "./overview.css";

const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });

export function Overview({ products, orders, categories, slug }: {
  products: MerchantProduct[]; orders: Order[]; categories: Category[]; slug: string;
}) {
  const active = products.filter(product => product.visible);
  const awaiting = orders.filter(order => order.status === "requested" && !order.confirmed_at);
  const metrics = [
    ["Pedidos a confirmar", awaiting.length, ShoppingBag, "pedidos"],
    ["Produtos ativos", active.length, Package, "produtos"],
    ["Categorias", categories.length, Tags, "categorias"],
  ] as const;

  return <div className="merchant-home">
    <header className="merchant-home-intro">
      <div><h1>Visão geral</h1><p>Acompanhe os pedidos e organize seu catálogo.</p></div>
      <Link className="button" to="/painel" search={{ secao: "produtos", novo: true }}><Plus size={18} aria-hidden="true" /> Novo produto</Link>
    </header>
    <div className="merchant-home-metrics">
      {metrics.map(([label, count, Icon, section]) => <Link to="/painel" search={{ secao: section }} key={section}>
        <Icon size={18} aria-hidden="true" /><span>{label}</span><strong>{count}</strong><ArrowUpRight size={16} aria-hidden="true" />
      </Link>)}
    </div>
    <div className="merchant-home-grid">
      <section aria-labelledby="recent-title" className="merchant-home-orders">
        <header><h2 id="recent-title">Pedidos recentes</h2><Link to="/painel" search={{ secao: "pedidos" }}>Ver pedidos <ArrowRight size={15} aria-hidden="true" /></Link></header>
        {orders.length > 0 ? <ul>{orders.slice(0, 5).map(order => {
          const status = order.status === "paid" || (order.status === "requested" && order.confirmed_at) ? "Confirmado" :
            order.status === "requested" ? "A confirmar" : order.status === "canceled" ? "Cancelado" : "Aguardando pagamento";
          return <li key={order.id}><div><strong>{order.buyer}</strong><time dateTime={order.created_at}>{date.format(new Date(order.created_at))}</time></div>
            <div><strong>{money(order.total_cents)}</strong><span>{status}</span></div></li>;
        })}</ul> : <div className="merchant-home-empty"><ShoppingBag size={24} aria-hidden="true" /><p>Nenhum pedido recebido ainda.</p></div>}
      </section>
      <section aria-labelledby="catalog-title" className="merchant-home-catalog">
        <header><h2 id="catalog-title">Catálogo</h2><Store size={19} aria-hidden="true" /></header>
        <ul>{active.slice(0, 3).map(product => <li key={product.id}>
          {product.photos[0] ? <img src={product.photos[0]} alt="" /> : <Package size={18} aria-hidden="true" />}
          <span>{product.name}</span>
        </li>)}</ul>
        {active.length === 0 && <p>Nenhum produto ativo.</p>}
        <Link to="/painel" search={{ secao: "configuracao" }}>Editar aparência <ArrowRight size={15} aria-hidden="true" /></Link>
        <a href={`/loja/${encodeURIComponent(slug)}`}>Abrir vitrine <ArrowUpRight size={15} aria-hidden="true" /></a>
      </section>
    </div>
  </div>;
}
