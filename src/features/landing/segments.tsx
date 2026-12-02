import { ArrowUpRight, Dumbbell, House, Pause, Play, Shirt, Sparkles, Footprints } from "lucide-react";
import "./segments.css";

const segments = [
  { label: "Moda", slug: "colecoes", image: "moda-1-1", icon: Shirt },
  { label: "Beleza", slug: "rituais", image: "beleza-4-1", icon: Sparkles },
  { label: "Fitness", slug: "fitness", image: "fitness-1-1", icon: Dumbbell },
  { label: "Tênis", slug: "sneakers", image: "esporte-2-1", icon: Footprints },
  { label: "Casa e varejo", slug: "geral", image: "geral-1-1", icon: House },
];

export function Segments({ paused, toggleMotion }: { paused: boolean; toggleMotion: () => void }) {
  return <section className="kl-segment-band" aria-labelledby="kl-segments-title">
    <div className="kl-container kl-segment-content">
      <div className="kl-segment-heading">
        <h2 id="kl-segments-title">Encontre a vitrine do seu segmento.</h2>
        <button className="kl-pause" type="button" aria-label={paused ? "Reproduzir animações" : "Pausar animações"}
          onClick={toggleMotion}>{paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}</button>
      </div>
      <ul className="kl-segment-grid" data-reveal>
        {segments.map(({ label, slug, icon: Icon, image }) => <li key={slug}>
          <a className="kl-segment-card" href={`/loja/~${slug}`} aria-label={`Abrir demonstração de ${label}`}>
            <img src={`/store-demos/${image}.webp`} alt="" width="240" height="240" loading="lazy" />
            <span className="kl-segment-icon"><Icon size={19} aria-hidden="true" /></span>
            <span className="kl-segment-label">{label}<ArrowUpRight size={16} aria-hidden="true" /></span>
          </a>
        </li>)}
      </ul>
    </div>
  </section>;
}
