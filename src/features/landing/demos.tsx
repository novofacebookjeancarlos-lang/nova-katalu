import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";

const demos = [
  { id: "colecoes", label: "Moda", name: "Trama Solar", note: "Coleções por temporada, categorias ilustradas e escolha de tamanho." },
  { id: "classico", label: "Catálogo clássico", name: "Catálogo clássico", note: "Produtos em destaque, busca e navegação simples para qualquer segmento." },
];

export function DemoGallery() {
  const [active, setActive] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const current = demos[active];
  return <section className="kl-demo" id="demos">
    <div className="kl-container">
      <div className="kl-section-intro" data-reveal>
        <h2>Dois layouts. Escolha seu jeito de vender.</h2>
        <p>Abra uma demonstração e experimente a vitrine que mais combina com seu negócio.</p>
      </div>
      <div className="kl-gallery kl-gallery-two" aria-label="Escolher uma loja de demonstração">
        {demos.map((demo, i) => <button type="button" key={demo.id} className="kl-gallery-option"
          disabled={!ready} aria-pressed={active === i} onClick={() => setActive(i)} onFocus={() => setActive(i)}
          onMouseEnter={() => setActive(i)}>
          <img src={`/landing/${demo.id}.webp`} width={960} height={600} alt="" loading="lazy" />
          <span>{demo.label}</span>
        </button>)}
      </div>
      <div className="kl-demo-caption">
        <div key={current.id} className="kl-case-copy"><h3>{current.name}</h3><p>{current.note}</p></div>
        <a className="kl-button kl-button-light" href={`/loja/~${current.id}`}>Abrir loja de {current.label.toLowerCase()} <ArrowUpRight aria-hidden="true" size={19} /></a>
      </div>
    </div>
  </section>;
}
