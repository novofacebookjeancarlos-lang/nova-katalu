import {ArrowDownRight,ArrowUpRight} from "lucide-react";
import {NorteMark} from "./brand-mark";
import {Reveal} from "./stillform/reveal";
import manifest from "./stillform/editorial-manifest.json";

type PhotoId=keyof typeof manifest;
function EditorialPhoto({id,alt,sizes,focus="center"}:{id:PhotoId;alt:string;sizes:string;focus?:string}){
 const media=manifest[id];
 return <img src={media.variants.at(-1)!.src} srcSet={media.variants.map(v=>`${v.src} ${v.width}w`).join(", ")} sizes={sizes} width={media.width} height={media.height} alt={alt} loading="lazy" decoding="async" style={{objectPosition:focus}}/>;
}

export function NorteManifesto({collectionId}:{collectionId:string}){
 return <section className="pm-norte-intro pm-sf-editorial" aria-labelledby="pm-statement">
  <Reveal className="pm-norte-intro-copy">
   <p className="pm-sf-label">O essencial, bem feito</p>
   <h2 id="pm-statement">Menos ruído.<br/>Mais presença.</h2>
   <p>Formas precisas, texturas naturais e uma paleta que conversa entre si. Peças para acompanhar o seu ritmo, todos os dias.</p>
   <a className="pm-norte-cta" href={"#"+collectionId}>Explorar a coleção <ArrowDownRight size={18}/></a>
  </Reveal>
  <Reveal delay={100} className="pm-norte-intro-image"><EditorialPhoto id="look-moss-rust" alt="Cardigã verde-musgo sobre camiseta ferrugem" sizes="(min-width: 768px) 50vw, 100vw" focus="12% center"/></Reveal>
 </section>;
}

export function NorteLookbook({open}:{open:(id:string)=>void}){
 return <section id="lookbook" className="pm-norte-lookbook pm-sf-editorial" aria-labelledby="pm-lookbook-title">
  <Reveal className="pm-norte-look-head"><div><p className="pm-sf-label">Diário de estilo</p><h2 id="pm-lookbook-title">Em movimento.</h2></div><p>Uma coleção que se veste em camadas, combina e se reinventa.</p></Reveal>
  <div className="pm-norte-looks">
   <Reveal className="pm-norte-look pm-norte-look-first"><button type="button" onClick={()=>open("premium-demo-7")} aria-label="Comprar camiseta preta"><EditorialPhoto id="look-black-tee" alt="Camiseta preta usada por modelo" sizes="(min-width: 768px) 50vw, 90vw" focus="center 30%"/><span className="pm-norte-look-link">Camiseta Heavyweight <ArrowUpRight size={19}/></span></button></Reveal>
   <Reveal delay={120} className="pm-norte-look pm-norte-look-second"><button type="button" onClick={()=>open("premium-demo-5")} aria-label="Comprar moletom com capuz"><EditorialPhoto id="look-oxford-hoodie" alt="Modelo sentado usando moletom cinza com capuz" sizes="(min-width: 768px) 40vw, 88vw" focus="65% center"/><span className="pm-norte-look-link">Moletom com capuz <ArrowUpRight size={19}/></span></button></Reveal>
  </div>
  <Reveal className="pm-norte-material">
   <EditorialPhoto id="detail-lambswool" alt="Textura da lã e botão do cardigã" sizes="(min-width: 768px) 40vw, 100vw"/>
   <div><p className="pm-sf-label">De perto</p><h3>A qualidade mora nos detalhes.</h3><p>Malhas encorpadas, gola canelada e tramas que dão profundidade à peça. Veja o tecido, sinta a diferença na composição.</p><button type="button" className="pm-norte-cta" onClick={()=>open("premium-demo-3")}>Conhecer o cardigã <ArrowUpRight size={18}/></button></div>
  </Reveal>
 </section>;
}

export function NorteFooter({collectionId}:{collectionId:string}){
 return <footer className="pm-norte-footer"><div className="pm-norte-footer-main">
  <div><NorteMark large/><p>Essenciais, feitos para durar.</p></div>
  <nav aria-label="Navegação do rodapé"><a href="#rail">Arara</a><a href={"#"+collectionId}>Coleção</a><a href="#lookbook">Lookbook</a></nav>
 </div><div className="pm-norte-footer-bottom"><span>© {new Date().getFullYear()} Norte Estúdio · Loja demonstrativa</span><a href="https://kataluu.com.br/" target="_blank" rel="noopener noreferrer">Feito com Katálu</a></div></footer>;
}
