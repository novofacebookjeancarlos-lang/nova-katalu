import { createFileRoute } from "@tanstack/react-router";
import { brand } from "../lib/brand";
import { ArrowRight, Boxes, LayoutGrid, Store } from "lucide-react";
export const Route = createFileRoute("/")({ component: Home });
function Home() {
  return <><header className="site-nav kat-header">
      <a className="kat-brand" href="/"><Store aria-hidden="true" />{brand.name}</a>
      <nav aria-label="Principal"><a href="/loja/demonstracao">Ver catálogo</a><a className="kat-outline" href="/acesso">Entrar</a></nav>
    </header>
    <main><section className="kat-hero">
      <div className="kat-hero-copy">
        <h1>Seu catálogo online,<br />seus produtos em ordem.</h1>
        <p>Organize fotos, tamanhos e estoque no painel. Compartilhe a vitrine da sua loja e receba os pedidos pelo WhatsApp.</p>
        <div className="row">
          <a className="button kat-action" href="/acesso?modo=cadastro">Criar minha loja <ArrowRight aria-hidden="true" /></a>
          <a className="kat-outline" href="/loja/demonstracao">Ver demonstração</a>
        </div>
      </div>
      <figure className="kat-preview">
        <figcaption><LayoutGrid aria-hidden="true" /><span>Referência do painel Katálu · Produtos</span></figcaption>
        <img src="/kat-preview/produtos.webp" width="1500" height="719" alt="Painel Katálu com menu lateral, filtros e lista de produtos com foto, preço e status" fetchPriority="high" />
      </figure>
      <div className="kat-feature row"><Boxes aria-hidden="true" /> Produtos, fotos, variações e estoque no mesmo painel</div>
    </section>
    <section className="shell landing-block" id="planos">
      <h2>Um plano mensal para publicar sua loja</h2>
      <p>Preço de homologação. A oferta comercial será definida antes do lançamento.</p>
      <div className="card"><h3>Vitrina Mensal</h3><p>Catálogo público, quatro layouts, carrinho e painel para organizar seus produtos.</p><a className="button" href="/acesso?modo=cadastro">Criar conta</a></div>
      <table className="plan-table"><caption>Formas de receber pedidos</caption><thead><tr><th scope="col">Recurso</th><th scope="col">Catálogo</th><th scope="col">Loja virtual</th></tr></thead><tbody>
        <tr><th scope="row">Vitrine e variações</th><td>Sim</td><td>Sim</td></tr>
        <tr><th scope="row">Pedido pelo WhatsApp</th><td>Sim</td><td>Opcional</td></tr>
        <tr><th scope="row">Pagamento no site</th><td>—</td><td>Em integração</td></tr>
      </tbody></table>
    </section>
    <section className="shell landing-block"><h2>Conheça o painel</h2><p>Os pedidos ficam disponíveis para conferência. O editor reúne fotos, categorias, variações e estoque de cada produto.</p><a href="/painel">Abrir painel do lojista</a></section>
    <section className="shell landing-block"><h2>Perguntas frequentes</h2>
      <details><summary>Como publico minha loja?</summary><p>Crie sua conta, confirme a assinatura e siga a configuração de nome, cores, layout e primeiro produto.</p></details>
      <details><summary>Consigo mudar o layout depois?</summary><p>Sim. Edite o tema no painel e publique as alterações quando estiverem prontas.</p></details>
      <details><summary>Como funciona a assinatura de teste?</summary><p>A cobrança em sandbox usa dados fictícios e a publicação é liberada quando o provedor confirma a mensalidade.</p></details>
    </section>
    </main>
    <footer className="site-nav"><a href="/">{brand.name}</a><nav aria-label="Informações"><a href="/termos">Termos de homologação</a><a href="/privacidade">Privacidade</a></nav></footer></>;
}
