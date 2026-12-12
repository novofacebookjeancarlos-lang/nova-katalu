import {useState} from "react";
import {ArrowRight,ArrowUpRight,Check,CheckCircle2,ChevronDown,Globe,LayoutGrid,Monitor,ShoppingBag,Smartphone} from "lucide-react";
import {BrandLink} from "../../components/brand-link";
import {login,signup} from "./auth-links";
import {PublishedPlanCards,usePublishedPlans} from "../commercial-ui/plan-cards";
import {money} from "../commercial-ui/contracts";
import "./landing.css";

const benefits=[
 {icon:ShoppingBag,title:"Venda pelo WhatsApp ou online",description:"Escolha como receber seus pedidos."},
 {icon:LayoutGrid,title:"Gerencie tudo em um painel",description:"Produtos, preços, estoque e pedidos."},
 {icon:Globe,title:"Uma loja com a sua marca",description:"Personalize o visual e tenha seu próprio link."},
];
const liveDemo="https://teste-pagamento.kataluu.com.br/";
const demos=[
 {label:"Moda",src:"/landing/colecoes.webp",alt:"Loja de moda de demonstração da Katálu"},
 {label:"Catálogo clássico",src:"/landing/classico.webp",alt:"Catálogo clássico de demonstração da Katálu"},
] as const;

function ProductPreview(){
 const [selected,setSelected]=useState(0);
 const demo=demos[selected];
 return <figure className="kl-product">
  <div className="kl-product-stage">
   <div className="kl-preview-heading"><span><Monitor size={17} aria-hidden="true"/>Veja como sua loja pode ficar</span><span className="kl-preview-status"><i aria-hidden="true"/> Prévia</span></div>
   <div className="kl-preview-options" role="group" aria-label="Exemplos de layouts">
    {demos.map((item,index)=><button key={item.label} type="button" aria-pressed={selected===index} onClick={()=>setSelected(index)}>{item.label}</button>)}
   </div>
   <div className="kl-preview-canvas">
    <div className="kl-desktop"><div className="kl-window" aria-hidden="true"><i/><i/><i/><span><Globe size={12}/> Sua loja</span></div><img key={demo.src} src={demo.src} alt={demo.alt} width={960} height={600} fetchPriority="high"/></div>
    {selected===0&&<div className="kl-phone"><img src="/landing/product-mobile.webp" alt="Página de produto da demonstração no celular" width={320} height={738}/></div>}
   </div>
   <div className="kl-preview-footer"><span><Smartphone size={16} aria-hidden="true"/> Adaptada ao celular</span><a href={liveDemo} target="_blank" rel="noopener noreferrer">Abrir loja demo <ArrowUpRight size={15} aria-hidden="true"/></a></div>
  </div>
  <figcaption>Prévia dos layouts. Explore os produtos na loja demo real.</figcaption>
 </figure>;
}
export function Landing(){
 const presentation=usePublishedPlans();
 const {offers,trial,loading,error}=presentation;
 const ready=!loading&&!error;
 const available=offers.filter(o=>o.state==="available"&&o.offerId&&o.monthlyUnitCents!==null);
 const min=available.length?Math.min(...available.map(o=>o.monthlyUnitCents!)):null;
 const action=ready&&trial?"Testar 7 dias grátis":"Criar minha loja";
 const note=ready&&trial?"Sem cartão. Sem pagamento antecipado.":"Confira as condições antes de contratar.";
 const canStart=ready&&available.length>0;
 return <div className="kl-page">
  <header className="kl-header"><div className="kl-container kl-nav"><BrandLink/><nav aria-label="Navegação principal"><a className="kl-nav-plan" href="#planos">Planos</a><a className="kl-login" href={login}>Entrar</a><a className="vt-button kl-header-cta" data-variant="primary" href={canStart||loading?signup:"#planos"}>{ready&&trial?"Testar grátis":"Começar"}<ArrowRight size={16} aria-hidden="true"/></a></nav></div></header>
  <main>
   <section className="kl-hero"><div className="kl-container kl-hero-grid">
    <div className="kl-hero-copy">
     <p className="kl-kicker"><span aria-hidden="true"/> PARA QUEM VENDE PRODUTOS</p>
     <h1>Tenha sua própria <span>loja virtual profissional.</span></h1>
     <p className="kl-lead">Venda pelo WhatsApp ou com pagamento online. Monte sua loja em poucos passos, sem programar.</p>
     <div className="kl-offer" aria-live="polite" aria-atomic="true">{ready&&min!==null?<>
      {trial&&<strong><CheckCircle2 size={19} aria-hidden="true"/> 7 dias grátis</strong>}
      <span>{trial?"Depois, a partir de":"Planos a partir de"} <b>{money(min)}</b><small>/mês</small></span>
     </>:<span>{loading?"Consultando planos e ofertas…":error?"Consulte os planos disponíveis abaixo.":"Nenhum plano disponível no momento."}</span>}</div>
     <div className="kl-hero-actions"><a className="vt-button kl-cta" data-variant="primary" href={canStart||loading?signup:"#planos"}>{canStart||loading?action:"Consultar planos"}<ArrowRight size={20} aria-hidden="true"/></a><a className="vt-button kl-demo-cta" data-variant="secondary" href={liveDemo} target="_blank" rel="noopener noreferrer">Ver loja demo <ArrowUpRight size={17} aria-hidden="true"/></a></div>
     <p className="kl-note"><CheckCircle2 size={16} aria-hidden="true"/>{loading?"Confira os planos e condições no cadastro.":error?"Consulte a disponibilidade dos planos.":note}{ready&&trial?" Para novos clientes elegíveis.":""}</p>
    </div>
    <ProductPreview/>
   </div></section>
   <section className="kl-container kl-benefits" aria-label="O que você recebe">{benefits.map(({icon:Icon,title,description})=><article key={title}><span className="kl-benefit-icon"><Icon size={24} aria-hidden="true"/></span><div><h2>{title}</h2><p>{description}</p></div></article>)}</section>
   <section id="planos" className="kl-plan-band"><div className="kl-container kl-plans"><div className="kl-intro">
    <p className="kl-kicker">PLANOS MENSAIS</p><h2>{ready&&trial?"Escolha seu plano":"Escolha seu plano."}</h2><p>{ready&&trial?"7 dias grátis, com os recursos incluídos no plano escolhido.":"Do catálogo à loja virtual, escolha como quer vender."}</p>
   </div><PublishedPlanCards accountHref={signup} presentation={presentation}/></div></section>
   <section className="kl-container kl-faq" aria-labelledby="duvidas"><div className="kl-intro"><h2 id="duvidas">Dúvidas frequentes</h2><p>Tudo o que você precisa saber para começar.</p></div><div className="kl-questions">
    {ready&&trial&&<details><summary>Como funcionam os 7 dias grátis?<ChevronDown size={20} aria-hidden="true"/></summary><p>Crie sua conta, confirme seu e-mail, escolha o endereço da loja e o plano. Você ativa o teste sem pagamento antecipado. A primeira cobrança Pix é prevista para o fim do período; você pode cancelar a cobrança futura antes do vencimento pelo painel.</p></details>}
    <details><summary>Qual é a diferença entre Catálogo e Loja virtual?<ChevronDown size={20} aria-hidden="true"/></summary><p>No Catálogo, os clientes enviam pedidos pelo WhatsApp. Na Loja virtual, você pode configurar também o checkout online.</p></details>
    <details><summary>Preciso saber programar?<ChevronDown size={20} aria-hidden="true"/></summary><p>Não. Escolha um layout, personalize as informações, cadastre seus produtos e publique pelo painel.</p></details>
    <details><summary>A plataforma entrega a loja pronta?<ChevronDown size={20} aria-hidden="true"/></summary><p>Você recebe as ferramentas para montar e editar sua própria loja. O cadastro dos produtos e a personalização são feitos por você.</p></details>
    </div>
    {canStart&&<div className="kl-last"><h2>Seu próximo pedido começa aqui.</h2><a className="vt-button kl-cta" data-variant="primary" href={signup}>{action}<ArrowRight size={20} aria-hidden="true"/></a><p className="kl-note"><Check size={16} aria-hidden="true"/>{note}</p></div>}
   </section>
  </main>
  <footer className="kl-footer"><div className="kl-container kl-footer-inner"><BrandLink/><nav aria-label="Informações legais"><a href="/termos">Termos de uso</a><a href="/privacidade">Privacidade</a><a href="/cookies">Cookies</a></nav></div></footer>
 </div>;
}
