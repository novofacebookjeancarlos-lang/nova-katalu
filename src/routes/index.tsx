import { BrandLink } from "../components/brand-link";
import { brand } from "../lib/brand";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowDown, ArrowRight, BarChart3, CheckCircle2, ChevronRight, ClipboardList, LayoutGrid, Menu, Package, ShoppingBag, Store, UsersRound } from "lucide-react";
import "../styles/remote-landing.css";

export const Route = createFileRoute("/")({ component: Home });

function DashboardIllustration() {
  return <div className="remote-landing-preview" aria-label="Exemplo ilustrativo da interface administrativa Use Link">
    <aside className="remote-landing-preview-nav" aria-hidden="true">
      <img className="remote-landing-preview-symbol" src={brand.logo} alt="" />
      <LayoutGrid size={15}/><ShoppingBag size={15}/><Package size={15}/><UsersRound size={15}/><BarChart3 size={15}/>
    </aside>
    <div className="remote-landing-preview-main">
      <header><div><strong>Bem-vindo ao seu painel</strong><small>Exemplo demonstrativo da interface.</small></div><span>Visão geral</span></header>
      <div className="remote-landing-preview-content">
        <h3>Gestão simples, do produto ao pedido</h3>
        <div className="remote-landing-preview-stats">
          <div><span>Produtos ativos</span><strong>128</strong><small>Seu catálogo organizado</small></div>
          <div><span>Pedidos recebidos</span><strong>36</strong><small>Novas oportunidades</small></div>
          <div><span>Clientes</span><strong>240</strong><small>Seu negócio crescendo</small></div>
        </div>
        <div className="remote-landing-preview-lower">
          <div><h4>Organize seus próximos passos</h4>
            <p><CheckCircle2 size={15}/> Cadastre seus melhores produtos</p>
            <p><CheckCircle2 size={15}/> Personalize a identidade da loja</p>
            <p><CheckCircle2 size={15}/> Compartilhe a vitrine com clientes</p>
          </div>
          <div><h4>Pedidos recentes</h4><span className="remote-landing-preview-order">Pedido #1024 <b>Recebido</b></span><span className="remote-landing-preview-order">Pedido #1023 <b>Confirmado</b></span></div>
        </div>
      </div>
    </div>
  </div>;
}
function Home() {
  return <>
    <div className="remote-landing-purple">
      <header className="remote-landing-nav">
        <div className="remote-landing-nav-left"><div className="remote-landing-brand"><BrandLink /></div>
          <nav aria-label="Principal" className="remote-landing-links">
            <a href="#recursos">Plataforma</a><a href="#como-funciona">Como funciona</a><a href="#planos">Planos</a><a href="#perguntas">Dúvidas</a>
            <a className="remote-landing-nav-menu" href="#recursos"><Menu size={17} aria-hidden="true" /> Menu</a>
          </nav>
        </div>
        <nav aria-label="Minha conta" className="remote-landing-nav-actions">
          <a href="/acesso">Entrar</a><a href="/acesso?modo=cadastro">Criar conta <ArrowRight size={16} aria-hidden="true" /></a>
        </nav>
      </header>
      <main>
        <section className="remote-landing-hero">
          <div className="remote-landing-hero-copy">
            <h1>Sua loja online, pronta para vender.</h1>
            <p>Uma plataforma para criar seu catálogo, organizar produtos, acompanhar pedidos e vender mais. Simples de configurar, fácil de administrar.</p>
            <div className="remote-landing-ctas"><a href="/acesso?modo=cadastro">Criar minha loja <ArrowRight size={18} aria-hidden="true"/></a><a href="/loja/demonstracao">Ver catálogo de demonstração <ChevronRight size={18} aria-hidden="true"/></a></div>
          </div>
          <DashboardIllustration />
        </section>
        <section className="remote-landing-industries" aria-label="Ideal para seu negócio">
          <span>MODA E ACESSÓRIOS</span><span>BELEZA</span><span>VAREJO</span><span>DECORAÇÃO</span><span>PRODUTOS DIGITAIS</span>
        </section>
        <a className="remote-landing-scroll" href="#recursos" aria-label="Ver recursos"><ArrowDown size={25} aria-hidden="true"/></a>
      </main>
    </div>
    <section className="remote-landing-section" id="recursos">
      <div className="remote-landing-section-heading"><small>PLATAFORMA {brand.name.toUpperCase()}</small><h2>O essencial para sua loja funcionar bem.</h2><p>Mais controle para você. Uma experiência mais simples para seus clientes.</p></div>
      <div className="remote-landing-features">
        <article><span><Package size={25}/></span><h3>Catálogo organizado</h3><p>Cadastre produtos, fotos, preços, categorias e variações no mesmo lugar.</p></article>
        <article><span><ShoppingBag size={25}/></span><h3>Gestão de pedidos</h3><p>Acompanhe o que seus clientes solicitaram e organize o atendimento.</p></article>
        <article><span><Store size={25}/></span><h3>Sua identidade visual</h3><p>Personalize a aparência da vitrine com logo, cores, banner e layout.</p></article>
      </div>
    </section>
    <section className="remote-landing-process" id="como-funciona">
      <div className="remote-landing-section-heading"><small>COMECE EM POUCOS PASSOS</small><h2>Do cadastro à sua primeira venda.</h2></div>
      <div className="remote-landing-steps">
        <article><span>01</span><h3>Crie sua conta</h3><p>Cadastre-se e escolha como deseja vender.</p></article>
        <article><span>02</span><h3>Configure sua loja</h3><p>Adicione sua marca, produtos e informações.</p></article>
        <article><span>03</span><h3>Compartilhe sua vitrine</h3><p>Mostre seu catálogo aos clientes e acompanhe os pedidos.</p></article>
      </div>
      <a href="/acesso?modo=cadastro" className="remote-landing-dark-cta">Começar agora <ArrowRight size={18} aria-hidden="true"/></a>
    </section>
    <section className="remote-landing-section remote-landing-plans" id="planos">
      <div className="remote-landing-section-heading"><small>PLANOS</small><h2>Escolha como quer vender.</h2><p>Comece com a modalidade que atende à sua operação e personalize sua vitrine.</p></div>
      <div className="remote-landing-plan-grid">
        <article><span>CATÁLOGO</span><h3>Catálogo público</h3><p>Mostre seus produtos e receba pedidos pelo WhatsApp.</p><div><CheckCircle2 size={17}/> Produtos e categorias</div><div><CheckCircle2 size={17}/> Fotos e variações</div><div><CheckCircle2 size={17}/> Vitrine personalizada</div><a href="/acesso?modo=cadastro">Criar catálogo <ArrowRight size={17}/></a></article>
        <article><span>LOJA VIRTUAL</span><h3>Loja online</h3><p>Prepare sua estrutura para vendas completas pela internet.</p><div><CheckCircle2 size={17}/> Gestão de produtos</div><div><CheckCircle2 size={17}/> Organização de pedidos</div><div><CheckCircle2 size={17}/> Ferramentas para vender</div><a href="/acesso?modo=cadastro">Criar loja virtual <ArrowRight size={17}/></a></article>
      </div>
    </section>
    <section className="remote-landing-section remote-landing-faq" id="perguntas"><div className="remote-landing-section-heading"><small>PERGUNTAS FREQUENTES</small><h2>Ficou alguma dúvida?</h2></div>
      <details><summary>Como publico minha loja?</summary><p>Crie sua conta, configure sua vitrine e conclua as etapas disponíveis no painel.</p></details>
      <details><summary>Posso alterar o visual depois?</summary><p>Sim. No painel você pode mudar cores, layout e imagens da sua loja e publicar as alterações.</p></details>
      <details><summary>Posso receber pedidos pelo WhatsApp?</summary><p>Sim. O catálogo permite que seus clientes enviem pedidos diretamente pelo WhatsApp.</p></details>
    </section>
    <footer className="remote-landing-footer"><BrandLink/><p>Organize sua loja. Amplie suas vendas.</p><nav aria-label="Informações"><a href="/termos">Termos de uso</a><a href="/privacidade">Privacidade</a><a href="/acesso">Entrar</a></nav></footer>
  </>;
}
