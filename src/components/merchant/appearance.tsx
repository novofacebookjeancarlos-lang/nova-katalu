import { demoStorePath } from "../../lib/store-demos";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Eye, Image, LayoutGrid, Palette, Store, Type, Upload } from "lucide-react";
import { defaultTheme, layoutNames, layouts, resolveLayout, type Catalog, type Theme } from "../../lib/catalog";
import { MediaField } from "../media-field";
import "./appearance.css";

const fonts = [
  { id: "moderno", name: "Sans-serif moderna", family: "system-ui" },
  { id: "editorial", name: "Georgia e sans-serif", family: "Georgia, serif" },
  { id: "classico", name: "Palatino e sans-serif", family: "Palatino, Georgia, serif" },
];
const accents = ["#3d5145", "#2455a4", "#a84932", "#24262e", "#883c62"];

export function Appearance({ db, catalog, update, publish }: {
  db: SupabaseClient;
  catalog: Catalog;
  update: (values: Partial<Theme>) => void;
  publish: () => Promise<void>;
}) {
  const { theme } = catalog;
  const [uploading, setUploading] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [view, setView] = useState<"desktop" | "mobile">("mobile");
  const updateUpload = (area: string, busy: boolean) =>
    setUploading(current => busy ? [...current, area] : current.filter(item => item !== area));
  const products = catalog.products.slice(0, 4);
  const productColumns = resolveLayout(theme.layout) === "esporte" ? 3 : 4;

  return <div className="appearance" id="configuracao">
    <header className="appearance-heading">
      <div><h1>Aparência</h1><p>Personalize a identidade visual e o layout da sua vitrine.</p></div>
      <button type="button" disabled={publishing || uploading.length > 0 || !theme.name.trim()} onClick={async () => {
        setPublishing(true);
        try { await publish(); } finally { setPublishing(false); }
      }}>{publishing ? "Publicando…" : "Publicar alterações"}</button>
    </header>
    <div className="appearance-grid">
      <div className="appearance-sections">
        <section className="appearance-card">
          <h2><LayoutGrid aria-hidden="true" /> Layout da loja</h2>
          <p>Escolha como seus produtos aparecem na vitrine.</p>
          <fieldset className="appearance-options">
            <legend className="sr-only">Layout da loja</legend>
            {layouts.map(layout => <div className="appearance-layout-item" key={layout}><label className="appearance-option">
              <span className="appearance-diagram" data-layout={layout} aria-hidden="true">
                <span /><span /><span /><span />
              </span>
              <span className="appearance-choice"><input type="radio" name="appearance-layout" checked={resolveLayout(theme.layout) === layout}
                onChange={() => update({ layout })} />{layoutNames[layout]}</span>
            </label><a href={demoStorePath(layout)} target="_blank" rel="noopener">Ver demo de {layoutNames[layout]}</a></div>)}
          </fieldset>
        </section>
        <section className="appearance-card">
          <h2><Image aria-hidden="true" /> Logo e banner</h2>
          <p>Imagens exibidas no topo da vitrine.</p>
          <div className="appearance-media">
            {(["logo", "banner"] as const).map(area => <div key={area} className="appearance-upload" data-area={area}>
              <div className="appearance-image">
                {theme[area] ? <img src={theme[area]} alt={area === "logo" ? "Logo atual" : "Banner atual"} /> :
                  <Image size={24} aria-hidden="true" />}
              </div>
              <MediaField db={db} shop={catalog.id} area={area === "logo" ? "logo" : "product"}
                label={<><Upload size={16} aria-hidden="true" /> {area === "logo" ? "Enviar logo" : "Enviar banner"}</>}
                onUploadChange={busy => updateUpload(area, busy)}
                onUploaded={([url]) => update({ [area]: url })} />
              {theme[area] && <button className="appearance-quiet" type="button" onClick={() => update({ [area]: undefined })}>
                Remover {area}
              </button>}
            </div>)}
          </div>
        </section>
        <section className="appearance-card">
          <h2><Palette aria-hidden="true" /> Cor de destaque</h2>
          <p>Defina a cor dos botões e destaques do catálogo.</p>
          <div className="appearance-swatches">
            {accents.map(accent => <button key={accent} type="button" style={{ backgroundColor: accent }}
              aria-label={`Usar cor ${accent}`} aria-pressed={theme.accent === accent} onClick={() => update({ accent })} />)}
            <label>Cor personalizada <input type="color" value={theme.accent ?? defaultTheme.accent}
              onChange={e => update({ accent: e.target.value })} /></label>
          </div>
        </section>
        <section className="appearance-card">
          <h2><Type aria-hidden="true" /> Tipografia</h2>
          <p>Escolha a fonte usada no título da vitrine.</p>
          <fieldset className="appearance-options appearance-fonts">
            <legend className="sr-only">Tipografia</legend>
            {fonts.map(font => <label className="appearance-option appearance-choice" key={font.id}>
              <input type="radio" name="appearance-font" checked={theme.font === font.id} onChange={() => update({ font: font.id })} />
              <span style={{ fontFamily: font.family }}>{font.name}</span>
            </label>)}
          </fieldset>
        </section>
        <section className="appearance-card">
          <h2><Store aria-hidden="true" /> Dados da loja</h2>
          <p>{catalog.sales_mode === "storefront" ? "Loja Virtual" : "Catálogo por WhatsApp"}</p>
          <div className="form-grid">
            <label>Nome<input value={theme.name} onChange={e => update({ name: e.target.value })} /></label>
            <label>Segmento<input value={theme.segment ?? ""} onChange={e => update({ segment: e.target.value })} /></label>
            <label>WhatsApp com DDI<input type="tel" value={theme.whatsapp ?? ""} onChange={e => update({ whatsapp: e.target.value })} /></label>
          </div>
        </section>
      </div>
      <aside className="appearance-card appearance-preview" aria-labelledby="appearance-preview-title">
        <h2 id="appearance-preview-title"><Eye aria-hidden="true" /> Prévia da vitrine</h2>
        <div className="appearance-devices" aria-label="Formato da prévia" role="group">
          <button type="button" aria-pressed={view === "mobile"} onClick={() => setView("mobile")}>Celular</button>
          <button type="button" aria-pressed={view === "desktop"} onClick={() => setView("desktop")}>Desktop</button>
        </div>
        <div className="appearance-preview-window" data-view={view} aria-label={`Prévia em formato ${view === "mobile" ? "celular" : "desktop"}`}>
          <div className="appearance-preview-brand" style={{ borderColor: theme.accent, fontFamily: fonts.find(font => font.id === theme.font)?.family }}>
            {theme.logo && <img src={theme.logo} alt="" />}<strong>{theme.name || "Sua loja"}</strong>
            {theme.segment && <span>{theme.segment}</span>}
          </div>
          {theme.banner && <img className="appearance-preview-banner" src={theme.banner} alt="" />}
          {products.length ? <ul style={{ gridTemplateColumns: `repeat(${view === "mobile" && productColumns > 1 ? 2 : productColumns}, minmax(0, 1fr))` }}>
            {products.map(product => <li key={product.id}>
              {product.photos[0] && <img src={product.photos[0]} alt="" />}<span>{product.name}</span>
            </li>)}
          </ul> : <p className="appearance-preview-empty">Produtos publicados aparecerão aqui.</p>}
        </div>
      </aside>
    </div>
  </div>;
}
