import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Eye, Monitor, Smartphone, X } from "lucide-react";
import { useId, useState } from "react";
import { selectableStorefrontIds, themeNames, type LayoutId } from "../../features/storefront/config/defaults";
import { getStoreDemo } from "../../features/storefront/demo/catalogs";
import { StorefrontPreview } from "./storefront-preview";
import "./theme-picker.css";
import type { Catalog, Theme } from "../../lib/catalog";

export function ThemePicker({ theme, update, catalog }: { theme: Theme; catalog?: Catalog; update: (values: Partial<Theme>) => void }) {
  const reduce=useReducedMotion();
  const selected: LayoutId = theme.layoutId ?? "classico";
  const [showPreview, setShowPreview] = useState(false);
  const [view, setView] = useState<"mobile" | "desktop">("mobile");
  const previewId = useId();
  const demo = getStoreDemo(`~${selected}`);
  const previewCatalog = {
    ...(catalog ?? demo ?? { id: "demo", slug: "~geral" }),
    theme: { ...theme, banner: theme.banner || demo?.theme.banner, layoutId: selected },
    products: catalog?.products.length ? catalog.products : demo?.products ?? [],
  };

  return <fieldset className="appearance-options layout-demo-picker">
    <legend>Layout da vitrine</legend>
    {selected!=="colecoes"&&selected!=="classico"&&<p>Seu layout atual ({themeNames[selected]}) foi preservado. Para trocar, escolha Moda ou Catálogo clássico.</p>}
    <div className="layout-demo-grid">
      {selectableStorefrontIds.map(id => <motion.div whileHover={reduce?undefined:{y:-3}} whileTap={reduce?undefined:{scale:.985}} className="layout-demo-option" key={id} data-selected={selected === id}>
        <label>
          <img src={`/landing/${id}.webp`} width={960} height={600} alt="" loading="lazy" />
          <span><input type="radio" name={`storefront-theme-${previewId}`} checked={selected === id}
            onChange={() => update({ layoutId: id })} />{themeNames[id]}</span>
        </label>
        <a href={`/loja/~${id}`} target="_blank" rel="noopener noreferrer" aria-label={`Ver demo de ${themeNames[id]}`}>
          Ver demo <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </motion.div>)}
    </div>
    <div className="layout-preview-panel">
      <div className="layout-preview-toolbar">
        <button type="button" className="layout-preview-toggle" aria-expanded={showPreview} aria-controls={previewId}
          onClick={() => setShowPreview(current => !current)}>
          {showPreview ? <X size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
          {showPreview ? "Fechar prévia" : "Ver prévia na minha vitrine"}
        </button>
        {showPreview && <div className="layout-preview-devices vitrina-segments" role="group" aria-label="Formato da prévia"><AnimatedBackground activeId={view}>{(["mobile","desktop"] as const).map(device=><button key={device} type="button" data-id={device} aria-pressed={view===device} onClick={()=>setView(device)}>{device==="mobile"?<Smartphone size={16} aria-hidden="true"/>:<Monitor size={16} aria-hidden="true"/>}{device==="mobile"?"Celular":"Computador"}</button>)}</AnimatedBackground></div>}
      </div>
      <div id={previewId} hidden={!showPreview}>
        {showPreview && <motion.div className="layout-preview-stage" initial={reduce?false:{y:8}} animate={{y:0}}>
          <div className="appearance-preview-window" data-view={view} role="region" tabIndex={0}
            aria-label={`Prévia do layout ${themeNames[selected]}`}>
            <StorefrontPreview key={selected} catalog={previewCatalog} device={view}/>
          </div>
        </motion.div>}
      </div>
    </div>
  </fieldset>;
}
