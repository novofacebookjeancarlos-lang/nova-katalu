import { Link } from "@tanstack/react-router";
import { ArrowRight, Boxes, CircleCheck, Package, Plus, Settings, ShoppingBag, Tags } from "lucide-react";
import { money } from "../../lib/brand";
import type { Order } from "./orders";
import type { Category, MerchantProduct } from "./types";

export function Overview({ products, orders, categories }: {
  products: MerchantProduct[]; orders: Order[]; categories: Category[];
}) {
  const visible = products.filter(product => product.visible).length;
  const awaiting = orders.filter(order => order.status === "requested" && !order.confirmed_at).length;
  const indicators = [
    { label: "Produtos cadastrados", value: products.length, icon: Package, section: "produtos" },
    { label: "Visíveis no catálogo", value: visible, icon: Boxes, section: "produtos" },
    { label: "Categorias", value: categories.length, icon: Tags, section: "categorias" },
    { label: "Pedidos a confirmar", value: awaiting, icon: ShoppingBag, section: "pedidos" },
  ] as const;

  return <div className="merchant-overview">
    <div className="merchant-overview-title">
      <h1>Visão geral</h1>
      <span className="merchant-published"><CircleCheck size={16} aria-hidden="true" /> Vitrine publicada</span>
    </div>
    <section className="merchant-callout" aria-labelledby="merchant-next-action">
      <div>
        <h2 id="merchant-next-action">{products.length ? "Seu catálogo, pronto para vender" : "Cadastre seu primeiro produto"}</h2>
        <p>{products.length ? "Adicione produtos e mantenha sua vitrine atualizada." : "Adicione um produto para os clientes encontrarem na vitrine."}</p>
      </div>
      <div className="row">
        <Link className="button kat-action" to="/painel" search={{ secao: "produtos", novo: true }}><Plus aria-hidden="true" /> Novo produto</Link>
        <Link className="kat-outline" to="/painel" search={{ secao: "configuracao" }}><Settings size={16} aria-hidden="true" /> Personalizar vitrine</Link>
      </div>
    </section>
    <section className="card merchant-indicators">
      <h2>Catálogo e operação</h2>
      <div className="merchant-metrics">
        {indicators.map(({ label, value, icon: Icon, section }) =>
          <Link key={label} className="merchant-metric" to="/painel" search={{ secao: section }}>
            <Icon size={18} aria-hidden="true" /><strong>{value}</strong><span>{label}</span>
          </Link>)}
      </div>
    </section>
    <section className="card merchant-recent">
      <header className="merchant-heading">
        <h2>Pedidos recentes</h2>
        <Link to="/painel" search={{ secao: "pedidos" }}>Ver pedidos <ArrowRight size={16} aria-hidden="true" /></Link>
      </header>
      {orders.length ? <ul>{orders.slice(0, 5).map(order =>
        <li key={order.id}><span>{order.buyer}</span><strong>{money(order.total_cents)}</strong></li>)}</ul> :
        <p>Nenhum pedido recebido ainda.</p>}
    </section>
  </div>;
}
