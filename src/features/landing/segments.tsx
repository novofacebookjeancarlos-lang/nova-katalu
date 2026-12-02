import { Pause, Play } from "lucide-react";
import "./segments.css";

const segments = [
  "Vinhos", "Móveis planejados", "Moda e acessórios", "Cafés especiais",
  "Beleza e perfumaria", "Pet shops", "Artesanato", "Fitness e suplementos",
  "Autopeças", "Presentes", "Papelaria", "Tênis e calçados", "Casa e decoração",
  "Eletrônicos", "Floriculturas", "Gastronomia",
];

export function Segments({ paused, toggleMotion }: { paused: boolean; toggleMotion: () => void }) {
  return <section className="kl-segment-band" aria-labelledby="kl-segments-title">
    <div className="kl-container kl-segment-heading">
      <h2 id="kl-segments-title">Para lojas de todos os segmentos.</h2>
      <button className="kl-pause" type="button" aria-label={paused ? "Reproduzir animações" : "Pausar animações"}
        onClick={toggleMotion}>{paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}</button>
    </div>
    <div className="kl-segment-window">
      <div className="kl-segment-track">
        {[0, 1].map(copy => <ul className="kl-segment-list" aria-hidden={copy ? true : undefined} key={copy}>
          {segments.map(label => <li key={label}>{label}</li>)}
        </ul>)}
      </div>
    </div>
  </section>;
}
