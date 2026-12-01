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
    ["Produtos publicados", active, `de ${products.length} cadastrados`, Package, "produtos"],
    ["Pedidos a confirmar", pending, "Aguardando atendimento", ShoppingBag, "pedidos"],
    ["Categorias", categories.length, "Organize seu catálogo", Tags, "categorias"],
  ] as const;
  const sample = products.find(product => product.visible && product.photos[0]);
  const href = `/loja/${slug}`;

  return <div className="merchant-overview vr-home">
    <header className="merchant-overview-title">
      <div><h2 className="vr-overview-label">Visão geral</h2><h1>Olá, bem-vindo à Vitrina</h1><p>Acompanhe sua loja e veja o que precisa de atenção hoje.</p></div>
      <span className="overview-date"><Clock size={16} aria-hidden="true" /> {date.format(new Date())}</span>
    </header>
    <section className="vr-home-notice" aria-label="Situação da vitrine">
      <Check size={17} aria-hidden="true" />
      <div><strong>Sua vitrine está publicada</strong><p>Os clientes já podem acessar seus produtos pelo endereço da loja.</p></div>
      <a href={href}>Abrir vitrine <ArrowRight size={15} aria-hidden="true" /></a>
    </section>
    <div className="vr-home-top">
      <section className="card vr-home-tasks">
        <header><div><h2>O que fazer agora</h2><p>Próximos passos para manter sua loja pronta para vender.</p></div></header>
        <div className="vr-home-task-list">
          <Link to="/painel" search={{ secao: "pedidos" }}>
            <span className="vr-home-task-icon"><ShoppingBag size={20} aria-hidden="true" /></span>
            <span><strong>Acompanhe seus pedidos</strong><small>{pending ? `${pending} aguardando confirmação` : "Confira os pedidos recebidos"}</small></span><ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link to="/painel" search={{ secao: "produtos", novo: true }} aria-label="Novo produto">
            <span className="vr-home-task-icon"><Plus size={20} aria-hidden="true" /></span>
            <span><strong>Adicione produtos à vitrine</strong><small>Mantenha seu catálogo atualizado</small></span><ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link to="/painel" search={{ secao: "configuracao" }}>
            <span className="vr-home-task-icon"><Store size={20} aria-hidden="true" /></span>
            <span><strong>Personalize sua loja</strong><small>Atualize logo, banner, cores e layout</small></span><ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </section>
      <section className="card vr-home-quick">
        <h2>Sua vitrine está pronta</h2>
        <p>Compartilhe seu catálogo com seus clientes e comece a receber pedidos.</p>
        <a className="button" href={href}>Ver minha vitrine <ArrowRight size={16} aria-hidden="true" /></a>
        {sample && <div className="vr-home-highlight"><img src={sample.photos[0]} alt="" width={46} height={46} /><div><strong>{sample.name}</strong><small>Produto em destaque</small></div></div>}
      </section>
    </div>
    <div className="merchant-metrics vr-home-metrics">
      {metrics.map(([label, value, detail, Icon, section]) =>
        <Link key={section} className="merchant-metric" to="/painel" search={{ secao: section }}>
          <span>{label}</span><Icon size={18} aria-hidden="true" /><strong>{value}</strong><small>{detail}</small>
        </Link>)}
    </div>
    <section className="card merchant-recent vr-home-orders">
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
      </div> : <p className="vr-home-empty">Os pedidos recebidos aparecerão aqui.</p>}
    </section>
  </div>;
}
