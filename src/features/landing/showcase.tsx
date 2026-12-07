import { useEffect, useState } from "react";
import { ArrowRight, LayoutGrid, MessageCircle, Package } from "lucide-react";

const panels = [
  { title: "Monte a vitrine", description: "Organize os produtos em categorias e escolha a aparência que combina com a sua marca.", image: "/landing/classico.webp", alt: "Vitrine Casa Estação com categorias e produtos", icon: LayoutGrid },
  { title: "Gerencie o catálogo", description: "Edite fotos, preços, estoque e variações pelo painel da loja.", image: "/kat-preview/produtos.webp", alt: "Tela de produtos do painel da Katálu", icon: Package },
  { title: "Receba pedidos", description: "O cliente escolhe as opções do produto, monta a sacola e encaminha o pedido ao seu WhatsApp.", image: "/landing/product-mobile.webp", alt: "Página de produto aberta em formato de celular", icon: MessageCircle },
];

export function Showcase() {
  const [selected, setSelected] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const panel = panels[selected];

  return <section className="kl-studio" id="como-funciona">
    <div className="kl-container kl-studio-grid">
      <div className="kl-studio-copy">
        <h2 data-reveal>Tudo o que você faz para colocar sua loja no ar.</h2>
        <div className="kl-studio-options" aria-label="Etapas de configuração" role="group">
          {panels.map(({ title, description, icon: Icon }, index) =>
            <div key={title}>
              <button type="button" disabled={!ready} aria-expanded={selected === index}
                aria-controls={`kl-stage-${index}`} onClick={() => setSelected(index)}>
                <Icon size={21} aria-hidden="true" /> {title} <ArrowRight size={17} aria-hidden="true" />
              </button>
              <p id={`kl-stage-${index}`} hidden={selected !== index}>{description}</p>
            </div>)}
        </div>
      </div>
      <figure className="kl-studio-image" data-mobile={selected === 2}>
        <img key={panel.image} src={panel.image} alt={panel.alt} loading="lazy" />
      </figure>
    </div>
  </section>;
}

export function StoreIdentity() {
  return <section className="kl-container kl-identity">
    <div className="kl-collage" aria-hidden="true">
      <img src="/landing/colecoes.webp" alt="" width={960} height={600} loading="lazy" />
      <img src="/landing/classico.webp" alt="" width={960} height={600} loading="lazy" />
    </div>
    <div data-reveal>
      <h2>Sua loja com a sua marca.</h2>
      <p>Escolha um layout, ajuste as cores e publique no seu ritmo. Os produtos continuam no catálogo quando você muda o visual.</p>
      <a href="#demos" className="kl-button kl-button-dark">Explorar os layouts <ArrowRight size={18} aria-hidden="true" /></a>
    </div>
  </section>;
}
