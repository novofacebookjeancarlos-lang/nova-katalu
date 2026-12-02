import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Check, LayoutGrid, Menu, MessageCircle, Package, Pause, Play, ShoppingBag } from "lucide-react";
import { BrandLink } from "../../components/brand-link";
import { brand } from "../../lib/brand";
import { DemoGallery } from "./demos";
import { CommercialSections, Plans } from "./commercial";
import { Showcase, StoreIdentity } from "./showcase";
import "./landing.css";
import "./experience.css";
import "./motion.css";

const signup = "/acesso?modo=cadastro";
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
    <div className="kl-reading-progress" aria-hidden="true" />
    <div className="kl-container kl-nav">
      <BrandLink className="kl-brand" />
      <nav className="kl-links" id="landing-navigation" data-open={open} aria-label="Principal">
        {navigation.map(item => <a key={item.id} href={`#${item.id}`} onClick={() => setOpen(false)}>{item.label}</a>)}
      </nav>
      <div className="kl-nav-actions">
        <a className="kl-login" href="/acesso">Entrar</a>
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
        <h1>Sua loja online, pronta para vender.</h1>
        <p>Monte seu catálogo, escolha a aparência da vitrine e receba pedidos pelo WhatsApp. Tudo pronto para compartilhar em um link.</p>
        <div className="kl-hero-actions">
          <a className="kl-button kl-button-mint" href={signup}>Criar minha loja <ArrowRight aria-hidden="true" size={19} /></a>
          <a className="kl-button kl-button-ghost" href="#demos">Ver lojas de demonstração <ArrowDown aria-hidden="true" size={17} /></a>
        </div>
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

const segments = ["Moda e acessórios", "Beleza", "Fitness", "Tênis", "Casa e decoração", "Varejo"];
const features = [
  { icon: LayoutGrid, title: "A vitrine leva sua marca", text: "Escolha um layout e ajuste cores, fontes, logo e banner. Veja a prévia antes de publicar." },
  { icon: Package, title: "Seu catálogo em ordem", text: "Organize produtos, categorias, fotos, preços e variações em um só painel." },
  { icon: MessageCircle, title: "Pedidos pelo WhatsApp", text: "O cliente monta a sacola na vitrine e envia o pedido para a sua loja." },
  { icon: ShoppingBag, title: "Pedidos no mesmo painel", text: "Consulte o que cada cliente pediu e acompanhe o atendimento." },
];

function Resources({ paused, toggleMotion }: { paused: boolean; toggleMotion: () => void }) {
  return <>
    <div className="kl-segments" aria-label="Segmentos atendidos">
      <div className="kl-segments-inner">{[0, 1].map(copy => <div key={copy} aria-hidden={copy ? true : undefined}>
        {segments.map(label => <span key={label}>{label}</span>)}
      </div>)}</div>
      <button className="kl-pause" type="button" aria-label={paused ? "Reproduzir animações" : "Pausar animações"}
        onClick={toggleMotion}>{paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}</button>
    </div>
    <section className="kl-container kl-section kl-resources" id="recursos">
      <div className="kl-section-intro" data-reveal>
        <h2>Da vitrine ao pedido, no mesmo lugar.</h2>
        <p>Compartilhe o link da sua loja e cuide dos produtos e dos pedidos pelo painel.</p>
      </div>
      <div className="kl-features" data-reveal>
        {features.map(({ icon: Icon, title, text }) => <article key={title}>
          <span className="kl-feature-icon"><Icon aria-hidden="true" size={25} /></span>
          <h3>{title}</h3><p>{text}</p>
        </article>)}
      </div>
    </section>
  </>;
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
      <Resources paused={paused} toggleMotion={() => setPaused(value => !value)} />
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
        <a href="/termos">Termos de uso</a><a href="/privacidade">Privacidade</a><a href="/acesso">Entrar</a>
      </nav>
      <small>{brand.description}</small>
    </footer>
  </div>;
}
