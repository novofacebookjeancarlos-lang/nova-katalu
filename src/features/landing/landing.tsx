import {ArrowRight,ArrowUpRight,Check,CheckCircle2,Globe,LayoutGrid,ShoppingBag} from "lucide-react";
import {BrandLink} from "../../components/brand-link";
import {login,signup} from "./auth-links";
import {PublishedPlanCards,usePublishedPlans} from "../commercial-ui/plan-cards";
import {money} from "../commercial-ui/contracts";
import "./landing.css";

const benefits=[
 {icon:ShoppingBag,title:"Venda do seu jeito",description:"Receba pedidos pelo WhatsApp ou venda com checkout online."},
 {icon:LayoutGrid,title:"Tudo em um painel",description:"Organize produtos, fotos, preços, estoque e pedidos."},
 {icon:Globe,title:"Sua marca, seu endereço",description:"Personalize sua vitrine e compartilhe o link com seus clientes."},
];
export function Landing(){
 const presentation=usePublishedPlans();
 const {offers,trial,loading,error}=presentation;
 const ready=!loading&&!error;
 const available=offers.filter(o=>o.state==="available"&&o.offerId&&o.monthlyUnitCents!==null);
 const min=available.length?Math.min(...available.map(o=>o.monthlyUnitCents!)):null;
 const action=trial?"Começar meus 7 dias grátis":"Criar minha loja";
 const href=signup;
 const note=trial?"Sem cartão ou pagamento antecipado. Para novos clientes elegíveis.":"Escolha seu plano e confira as condições antes de contratar.";
 return <div className="kl-page">
  <header className="kl-header"><div className="kl-container kl-nav"><BrandLink/><a className="kl-login" href={login}>Já tenho conta <ArrowUpRight size={16} aria-hidden="true"/></a></div></header>
  <main>
   <section className="kl-hero"><div className="kl-container kl-hero-grid">
    <div className="kl-hero-copy">
     <p className="kl-kicker">Para quem vende produtos</p>
     <h1>Tenha sua própria <span>loja virtual profissional.</span></h1>
     <p className="kl-lead">Crie sua vitrine, cadastre seus produtos e receba pedidos pelo WhatsApp ou pela internet. Sem precisar programar.</p>
     {ready&&min!==null&&<div className="kl-offer"><strong>{trial?"7 dias grátis":"Planos acessíveis"}</strong><span>{trial?"Depois, a partir de ":"A partir de "}<b>{money(min)}</b>/mês.</span></div>}
     {ready&&available.length>0&&<><a className="vt-button kl-cta" data-variant="primary" href={href}>{action}<ArrowRight size={20} aria-hidden="true"/></a><p className="kl-note"><CheckCircle2 size={16} aria-hidden="true"/>{note}</p></>}
     {loading&&<p role="status" className="kl-note">Consultando a oferta disponível…</p>}
     {error&&<a className="vt-button kl-cta" data-variant="primary" href="#planos">Consultar planos<ArrowRight size={20} aria-hidden="true"/></a>}
    </div>
    <figure className="kl-product">
     <div className="kl-product-stage">
      <div className="kl-desktop"><div className="kl-window" aria-hidden="true"><i/><i/><i/><span>Loja de demonstração</span></div><img src="/landing/colecoes.webp" alt="Demonstração real de uma loja de moda criada na Katálu" width={960} height={600} fetchPriority="high"/></div>
      <div className="kl-phone"><img src="/landing/product-mobile.webp" alt="Página de produto da demonstração no celular" width={320} height={738}/></div>
     </div>
     <figcaption>Veja como sua loja pode ficar. <a href="/loja/~colecoes" target="_blank" rel="noopener noreferrer">Abrir loja demo <ArrowUpRight size={15} aria-hidden="true"/></a></figcaption>
    </figure>
   </div></section>
   <section className="kl-container kl-benefits" aria-label="O que você recebe">{benefits.map(({icon:Icon,title,description})=><article key={title}><span className="kl-benefit-icon"><Icon size={22} aria-hidden="true"/></span><div><h2>{title}</h2><p>{description}</p></div></article>)}</section>
   <section id="planos" className="kl-plan-band"><div className="kl-container kl-plans"><div className="kl-intro">
    <h2>{ready&&trial?"Experimente antes de pagar.":"Escolha seu plano."}</h2><p>{ready&&trial?"Escolha o plano que faz sentido para seu negócio. O primeiro pagamento só é solicitado após o teste.":"Escolha como quer vender e veja os valores mensais."}</p>
   </div><PublishedPlanCards accountHref={signup} presentation={presentation}/></div></section>
   <section className="kl-container kl-faq" aria-labelledby="duvidas"><h2 id="duvidas">Dúvidas rápidas</h2>
    {ready&&trial&&<details><summary>Como funcionam os 7 dias grátis?</summary><p>Crie sua conta, confirme seu e-mail, escolha o endereço da loja e o plano. Você ativa o teste sem pagamento antecipado. A primeira cobrança Pix é prevista para o fim do período; você pode cancelar a cobrança futura antes do vencimento pelo painel.</p></details>}
    <details><summary>Qual é a diferença entre Catálogo e Loja virtual?</summary><p>No Catálogo, os clientes enviam pedidos pelo WhatsApp. Na Loja virtual, você pode configurar também o checkout online.</p></details>
    <details><summary>Preciso saber programar?</summary><p>Não. Escolha um layout, personalize as informações, cadastre seus produtos e publique pelo painel.</p></details>
    <details><summary>A plataforma entrega a loja pronta?</summary><p>Você recebe as ferramentas para montar e editar sua própria loja. O cadastro dos produtos e a personalização são feitos por você.</p></details>
    {ready&&available.length>0&&<div className="kl-last"><a className="vt-button kl-cta" data-variant="primary" href={href}>{action}<ArrowRight size={20} aria-hidden="true"/></a><p className="kl-note"><Check size={16} aria-hidden="true"/>{note}</p></div>}
   </section>
  </main>
  <footer className="kl-footer"><div className="kl-container kl-footer-inner"><BrandLink/><nav aria-label="Informações legais"><a href="/termos">Termos de uso</a><a href="/privacidade">Privacidade</a><a href="/cookies">Cookies</a></nav></div></footer>
 </div>;
}
