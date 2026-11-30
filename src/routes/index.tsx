import { createFileRoute } from "@tanstack/react-router";
import { brand } from "../lib/brand";
import { sample } from "../lib/catalog";
import { Storefront } from "../components/storefront";
export const Route = createFileRoute("/")({ component: Home });
function Home() {
  return <><header className="site-nav"><a className="wordmark" href="/">{brand.name}</a><nav aria-label="Principal"><a href="/loja/demonstracao">Demonstração</a><a href="/painel">Entrar</a></nav></header>
    <main className="landing">
      <section className="hero"><span className="eyebrow">{brand.description}</span><h1>Sua loja,<br />do seu jeito.</h1><p>Apresente seus produtos, receba pedidos e publique uma vitrine com a identidade da sua marca.</p>
        <a className="button" href="/checkout">Começar minha loja</a><a className="secondary" href="/loja/demonstracao">Ver uma loja de exemplo</a>
      </section>
      <div className="showcase"><Storefront catalog={sample} /></div>
    </main></>;
}
