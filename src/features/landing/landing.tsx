import { login, signup } from "./auth-links";
import {motion,useReducedMotion} from "motion/react";
import { ArrowUpRight, ClipboardList } from "lucide-react";
import { ScrollProgress } from "../../ui/vitrina/motion/progress";
import { BrandIcon } from "../storefront/shared/store-footer";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Check, LayoutGrid, Menu, Package, ShoppingBag } from "lucide-react";
import { BrandLink } from "../../components/brand-link";
import { brand } from "../../lib/brand";
import { Segments } from "./segments";
import { DemoGallery } from "./demos";
import { CommercialSections, Plans } from "./commercial";
import { Showcase, StoreIdentity } from "./showcase";
import "./landing.css";
import "./experience.css";
import "./motion.css";

const navigation = [
  { id: "recursos", label: "Plataforma" }, { id: "demos", label: "Lojas demo" },
  { id: "como-funciona", label: "Como funciona" }, { id: "planos", label: "Planos" },
];

function Header({ scrolled }: { scrolled: boolean }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return <header className="kl-header" data-scrolled={scrolled} onKeyDown={event => {
    if (event.key === "Escape" && open) { setOpen(false); toggle.current?.focus(); }
  }}>
    <ScrollProgress/>
    <div className="kl-container kl-nav">
      <BrandLink className="kl-brand" />
      <nav className="kl-links" id="landing-navigation" data-open={open} aria-label="Principal">
        {navigation.map(item => <a key={item.id} href={`#${item.id}`} onClick={() => setOpen(false)}>{item.label}</a>)}
      </nav>
      <div className="kl-nav-actions">
        <a className="kl-login" href={login}>Entrar</a>
        <a className="kl-button kl-button-dark" href={signup}>Criar conta <ArrowRight size={16} aria-hidden="true" /></a>
        <button ref={toggle} className="kl-menu" type="button" aria-label="Menu" aria-controls="landing-navigation"
          aria-expanded={open} onClick={() => setOpen(!open)}><Menu aria-hidden="true" size={22} /></button>
      </div>
    </div>
  </header>;
}

function Hero() {
  return <section className="kl-hero">
    <div className="kl-container kl-hero-grid">
      <div className="kl-hero-copy">
        <span className="kl-hero-kicker"><span aria-hidden="true"/> CATÁLOGO DIGITAL · SUA MARCA</span>
        <h1>Sua loja online, pronta para vender.</h1>
        <p>Crie seu catálogo ou sua loja virtual, organize os produtos e comece a vender pelo WhatsApp ou com checkout online. Tudo em um painel simples.</p>
        <div className="kl-hero-actions">
          <a className="kl-button kl-button-mint" href={signup}>Criar minha loja <ArrowRight aria-hidden="true" size={19} /></a>
          <a className="kl-button kl-button-ghost" href="#demos">Ver lojas de demonstração <ArrowDown aria-hidden="true" size={17} /></a>
        </div>
        <div className="kl-hero-details"><span><Check size={16}/> Layouts personalizáveis</span><span><Check size={16}/> Pedidos pelo WhatsApp e online</span></div>
      </div>
      <div className="kl-hero-stage"><div className="kl-hero-visual" aria-hidden="true">
        <div className="kl-orbit" />
        <div className="kl-desktop">
          <div className="kl-window"><span /><span /><span /><small>Trama Solar</small></div>
          <img src="/landing/colecoes.webp" alt="" width={960} height={600} fetchPriority="high" />
        </div>
        <div className="kl-phone"><img src="/landing/product-mobile.webp" alt="" width={320} height={738} /></div>
        <div className="kl-live"><Check size={17} /> Vitrine publicada</div>
      </div></div>
    </div>
  </section>;
}

function Resources() {
  const reduce=useReducedMotion();
  const hover=reduce?undefined:{y:-5};
  return <section className="kl-container kl-section kl-resources" id="recursos">
    <div className="kl-section-intro" data-reveal><span className="kl-eyebrow">O seu negócio, conectado</span><h2>Da vitrine ao pedido, no mesmo lugar.</h2><p>Compartilhe o link da sua loja e cuide dos produtos e dos pedidos pelo painel.</p></div>
    <div className="kl-features" data-reveal>
      <motion.article className="kl-feature-editorial" whileHover={hover}><div className="kl-feature-copy"><span className="kl-feature-icon"><LayoutGrid size={23}/></span><h3>A vitrine leva sua marca</h3><p>Escolha um layout e ajuste cores, fontes, logo e banner.</p><a href="#demos">Conhecer os layouts <ArrowUpRight size={16}/></a></div><div className="kl-feature-art kl-feature-art-catalog"><img src="/landing/colecoes.webp" alt="Exemplo de catálogo de moda" width={960} height={600} loading="lazy"/></div></motion.article>
      <motion.article className="kl-feature-editorial" whileHover={hover}><div className="kl-feature-copy"><span className="kl-feature-icon"><Package size={23}/></span><h3>Seu catálogo em ordem</h3><p>Organize produtos, fotos, preços, estoque e variações em um só painel.</p><a href="#como-funciona">Conhecer o painel <ArrowUpRight size={16}/></a></div><div className="kl-feature-art kl-feature-art-panel"><img src="/kat-preview/produtos.webp" alt="Exemplo de gerenciamento de produtos" loading="lazy"/></div></motion.article>
      <motion.article className="kl-feature-compact" whileHover={hover}><div className="kl-feature-copy"><span className="kl-feature-icon"><BrandIcon name="whatsapp"/></span><h3>Pedidos pelo WhatsApp</h3><p>Seu cliente monta a sacola e envia o pedido diretamente à loja.</p></div><div className="kl-feature-flow" aria-hidden="true"><span><ShoppingBag size={22}/> Sacola</span><ArrowRight size={18}/><span><BrandIcon name="whatsapp"/> WhatsApp</span></div></motion.article>
      <motion.article className="kl-feature-compact" whileHover={hover}><div className="kl-feature-copy"><span className="kl-feature-icon"><ClipboardList size={23}/></span><h3>Pedidos no mesmo painel</h3><p>Consulte o que cada cliente pediu e acompanhe seu atendimento.</p></div><div className="kl-feature-flow" aria-hidden="true"><span><ClipboardList size={22}/> Pedido</span><ArrowRight size={18}/><span><Check size={22}/> Venda</span></div></motion.article>
    </div>
  </section>;
}

export function Landing() {
  const [scrolled, setScrolled] = useState(false);
  const [paused, setPaused] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const top = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting));
    if (marker.current) top.observe(marker.current);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => top.disconnect();
    const reveal = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting) {
        target.classList.add("kl-revealed");
        reveal.unobserve(target);
      }
    }), { threshold: 0.14 });
    root.current?.querySelectorAll("[data-reveal]").forEach(target => reveal.observe(target));
    return () => { top.disconnect(); reveal.disconnect(); };
  }, []);
  return <div className="kl-page" ref={root} data-paused={paused}>
    <div className="kl-marker" ref={marker} aria-hidden="true" />
    <Header scrolled={scrolled} />
    <main>
      <Hero />
      <Segments paused={paused} toggleMotion={() => setPaused(value => !value)} />
      <Resources />
      <Plans />
      <DemoGallery />
      <StoreIdentity />
      <Showcase />
      <CommercialSections />
    </main>
    <footer className="kl-container kl-footer">
      <BrandLink className="kl-brand" />
      <nav aria-label="Informações">
        <a href="#recursos">Plataforma</a><a href="#demos">Lojas demo</a><a href="#perguntas">Dúvidas</a>
        <a href="/termos">Termos de uso</a><a href="/privacidade">Privacidade</a><a href="/cookies">Cookies</a><a href={login}>Entrar</a>
      </nav>
      <small>{brand.description}</small>
    </footer>
  </div>;
}
