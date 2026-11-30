import { createFileRoute } from "@tanstack/react-router";
import { brand } from "../lib/brand";
import { sample } from "../lib/catalog";
import { Storefront } from "../components/storefront";
export const Route = createFileRoute("/")({ component: Home });
function Home() {
  return <><header className="site-nav"><a className="wordmark" href="/">{brand.name}</a><nav aria-label="Principal"><a href="/loja/demonstracao">Demonstração</a><a href="/acesso">Entrar</a></nav></header>
    <main><div className="landing">
      <section className="hero"><span className="eyebrow">{brand.description}</span><h1>Sua loja,<br />do seu jeito.</h1><p>Apresente seus produtos, receba pedidos e publique uma vitrine com a identidade da sua marca.</p>
        <a className="button" href="/acesso?modo=cadastro">Começar minha loja</a><a className="secondary" href="/loja/demonstracao">Ver uma loja de exemplo</a>
      </section>
      <div className="showcase"><Storefront catalog={sample} /></div>
    </div>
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
