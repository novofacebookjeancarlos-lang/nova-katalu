import { useState } from "react";
import { storefrontIds, themeNames, type LayoutId } from "../../features/storefront/config/defaults";
import { getStoreDemo } from "../../features/storefront/demo/catalogs";
import { StorefrontPreview } from "./storefront-preview";
import type { Catalog, Theme } from "../../lib/catalog";

export function ThemePicker({ theme, update, catalog }: { theme: Theme; catalog?: Catalog; update: (values: Partial<Theme>) => void }) {
  const [selected, setSelected] = useState<LayoutId>(theme.layoutId ?? "geral");
  const [showPreview, setShowPreview] = useState(false);
  const [wide, setWide] = useState(false);
  const demo = getStoreDemo(`~${selected}`);
  const previewCatalog = {
    ...(catalog ?? demo ?? { id: "demo", slug: "~geral" }),
    theme: { ...theme, layoutId: selected },
    products: catalog?.products.length ? catalog.products : demo?.products ?? [],
  };
  return <fieldset className="appearance-options">
    <legend>Layout da vitrine</legend>
    {storefrontIds.map(id => <div className="appearance-option" key={id}>
      <label className="appearance-choice">
        <input type="radio" name="storefront-theme" checked={selected === id} onChange={() => { setSelected(id); setShowPreview(false); }} />
        {themeNames[id]}
      </label>
      <a href={`/loja/${getStoreDemo(`~${id}`)?.slug ?? "~geral"}`} target="_blank" rel="noopener noreferrer">Ver demo</a>
    </div>)}
    <button type="button" onClick={() => setShowPreview(current => !current)}>{showPreview ? "Fechar prévia" : "Ver prévia"}</button>
    <button type="button" disabled={selected === theme.layoutId} onClick={() => update({ layoutId: selected })}>Aplicar layout ao rascunho</button>
    {showPreview && <div className="appearance-theme-preview">
      <button type="button" onClick={() => setWide(current => !current)}>{wide ? "Ver no celular" : "Ver no computador"}</button>
      <div className="appearance-preview-window" data-view={wide ? "desktop" : "mobile"}>
        <StorefrontPreview key={selected} catalog={previewCatalog} />
      </div>
    </div>}
  </fieldset>;
}
