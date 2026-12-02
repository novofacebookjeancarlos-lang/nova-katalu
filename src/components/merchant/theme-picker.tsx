import { useState } from "react";
import { storefrontIds, themeNames, type LayoutId } from "../../features/storefront/config/defaults";
import { getStoreDemo } from "../../features/storefront/demo/catalogs";
import { StorefrontPreview } from "./storefront-preview";
import "./theme-picker.css";
import type { Catalog, Theme } from "../../lib/catalog";

export function ThemePicker({ theme, update, catalog }: { theme: Theme; catalog?: Catalog; update: (values: Partial<Theme>) => void }) {
  const selected: LayoutId = theme.layoutId ?? "geral";
  const [showPreview, setShowPreview] = useState(false);
  const [wide, setWide] = useState(false);
  const demo = getStoreDemo(`~${selected}`);
  const previewCatalog = {
    ...(catalog ?? demo ?? { id: "demo", slug: "~geral" }),
    theme: { ...theme, banner: theme.banner || demo?.theme.banner, layoutId: selected },
    products: catalog?.products.length ? catalog.products : demo?.products ?? [],
  };
  return <fieldset className="appearance-options layout-demo-picker">
    <legend>Layout da vitrine</legend>
    <div className="layout-demo-grid">
      {storefrontIds.map(id => <div className="layout-demo-option" key={id} data-selected={selected === id}>
        <label>
          <img src={`/landing/${id}.webp`} width={960} height={600} alt="" loading="lazy" />
          <span><input type="radio" name="storefront-theme" checked={selected === id}
            onChange={() => { update({ layoutId: id }); setShowPreview(false); }} />{themeNames[id]}</span>
        </label>
        <a href={`/loja/~${id}`} target="_blank" rel="noopener noreferrer"
          aria-label={`Ver demo de ${themeNames[id]}`}>Ver demo</a>
      </div>)}
    </div>
    <button type="button" aria-expanded={showPreview} onClick={() => setShowPreview(current => !current)}>
      {showPreview ? "Fechar prévia" : "Ver prévia na minha vitrine"}
    </button>
    {showPreview && <div className="appearance-theme-preview">
      <button type="button" onClick={() => setWide(current => !current)}>{wide ? "Ver no celular" : "Ver no computador"}</button>
      <div className="appearance-preview-window" data-view={wide ? "desktop" : "mobile"}>
        <StorefrontPreview key={selected} catalog={previewCatalog} />
      </div>
    </div>}
  </fieldset>;
}
