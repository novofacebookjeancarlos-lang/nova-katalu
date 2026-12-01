import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, Clock, Package, Plus, ShoppingBag, Store, Tags } from "lucide-react";
import { money } from "../../lib/brand";
import type { Order } from "../../features/orders";
import type { Category, MerchantProduct } from "./types";

const date = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
const orderDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function Overview({ products, orders, categories, slug }: {
  products: MerchantProduct[]; orders: Order[]; categories: Category[]; slug: string;
}) {
  const active = products.filter(product => product.visible).length;
  const pending = orders.filter(order => order.status === "requested" && !order.confirmed_at).length;
  const metrics = [
    ["Produtos ativos", active, `de ${products.length} cadastrados`, Package, "produtos"],
    ["Categorias", categories.length, "No seu catálogo", Tags, "categorias"],
    ["A confirmar", pending, "Pedidos aguardando você", ShoppingBag, "pedidos"],
  ] as const;
  const sample = products.find(product => product.visible && product.photos[0]);
  const href = `/loja/${slug}`;

  return <div className="merchant-overview">
    <header className="merchant-overview-title">
      <div><h1>Visão geral</h1><p>Tudo pronto para um novo dia de vendas.</p></div>
      <span className="overview-date"><Clock size={16} aria-hidden="true" /> Hoje, {date.format(new Date())}</span>
    </header>
    <div className="overview-live"><Check size={18} aria-hidden="true" />
      <div><strong>Sua vitrine está no ar</strong><small>{slug}</small></div>
      <a href={href}>Visitar vitrine ↗</a>
    </div>
    <div className="merchant-metrics">
      {metrics.map(([label, value, detail, Icon, section]) =>
        <Link key={section} className="merchant-metric" to="/painel" search={{ secao: section }}>
          <span>{label}</span><Icon size={18} aria-hidden="true" /><strong>{value}</strong><small>{detail}</small>
        </Link>)}
    </div>
    <div className="overview-split">
      <section className="card merchant-recent">
        <header className="merchant-heading"><h2>Pedidos recentes</h2>
          <Link to="/painel" search={{ secao: "pedidos" }}>Ver todos <ArrowRight size={14} aria-hidden="true" /></Link>
        </header>
        {orders.length ? <div className="overview-orders">
          <div className="overview-order-labels" aria-hidden="true"><span>Pedido / cliente</span><span>Data</span><span>Total</span><span>Status</span></div>
          <ul>{orders.slice(0, 4).map(order => {
            const waiting = !order.confirmed_at && order.status === "requested";
            const status = (order.status === "requested" && order.confirmed_at) || order.status === "paid" ? "Confirmado" :
              waiting ? "A confirmar" : order.status === "canceled" ? "Cancelado" : "Aguardando pagamento";
            return <li key={order.id}><strong>{order.buyer}</strong><time dateTime={order.created_at}>{orderDate.format(new Date(order.created_at))}</time>
              <strong>{money(order.total_cents)}</strong><span className="order-chip" data-pending={waiting}>{status}</span></li>;
          })}</ul>
        </div> : <p>Nenhum pedido recebido ainda.</p>}
        {pending > 0 && <p>{pending} {pending === 1 ? "pedido aguarda" : "pedidos aguardam"} confirmação.</p>}
      </section>
      <div>
        <section className="card overview-actions">
          <h2>O que vamos fazer hoje?</h2>
          <Link to="/painel" search={{ secao: "produtos", novo: true }}><Plus size={18} aria-hidden="true" /> <span>Novo produto<small>Cadastre novidades no catálogo.</small></span> <ArrowRight size={14} aria-hidden="true" /></Link>
          <Link to="/painel" search={{ secao: "configuracao" }}><Store size={18} aria-hidden="true" /> <span>Editar a vitrine<small>Personalize a aparência da sua loja.</small></span> <ArrowRight size={14} aria-hidden="true" /></Link>
        </section>
        {sample && <section className="overview-catalog"><h2>Seu catálogo em dia</h2><a href={href}>
          <img src={sample.photos[0]} width={44} height={44} alt="" /><span>{sample.name}<small>Disponível na vitrine</small></span>
        </a></section>}
      </div>
    </div>
  </div>;
}
