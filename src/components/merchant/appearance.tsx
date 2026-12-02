import { FooterSettingsEditor } from "./footer-settings";
import { LayoutOptions } from "./layout-options";
import { StorefrontTypePicker } from "./storefront-type-picker";
import { StorefrontPreview } from "./storefront-preview";
import { getStoreDemo } from "../../features/storefront/demo/catalogs";
import { ThemePicker } from "./theme-picker";
import { StorefrontSettingsEditor } from "./storefront-settings";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Eye, Image, LayoutGrid, Palette, Store, Upload } from "lucide-react";
import { defaultTheme, type Catalog, type Theme } from "../../lib/catalog";
import { MediaField } from "../media-field";
import { BannerManager } from "./banner-manager";
import "./appearance.css";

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
  const previewCatalog = { ...catalog, products: catalog.products.length ? catalog.products :
    getStoreDemo(`~${theme.layoutId}`)?.products ?? [] };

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
          <ThemePicker theme={theme} update={update} catalog={catalog} />
        </section>
        <section className="appearance-card">
          <h2><Image aria-hidden="true" /> Logo e banners</h2>
          <p>Imagens exibidas no topo da vitrine.</p>
          <div className="appearance-upload" data-area="logo">
            <div className="appearance-image">{theme.logo ? <img src={theme.logo} alt="Logo atual" /> : <Image size={24} aria-hidden="true" />}</div>
            <MediaField db={db} shop={catalog.id} area="logo"
              label={<><Upload size={16} aria-hidden="true" /> Enviar logo</>}
              onUploadChange={busy => updateUpload("logo", busy)}
              onUploaded={([url]) => update({ logo: url })} />
            {theme.logo && <button className="appearance-quiet" type="button" onClick={() => update({ logo: undefined })}>Remover logo</button>}
          </div>
          <BannerManager db={db} shop={catalog.id} theme={theme} update={update} onUploadChange={busy => updateUpload("banners", busy)} />
        </section>
        <section className="appearance-card">
          <h2><Palette aria-hidden="true" /> Cor de destaque</h2>
          <p>Defina a cor dos botões e destaques do catálogo.</p>
          <StorefrontTypePicker theme={theme} update={update} />
          <div className="appearance-swatches">
            <label>Cor personalizada <input type="color" value={theme.accent ?? defaultTheme.accent}
              onChange={e => update({ accent: e.target.value })} /></label>
          </div>
        </section>
        <LayoutOptions theme={theme} update={update} />
        <StorefrontSettingsEditor mode={catalog.sales_mode} settings={theme.settings} onChange={settings => update({ settings })} />
        <FooterSettingsEditor value={theme.settings?.footer} onChange={footer=>update({settings:{...theme.settings,footer}})} />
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
          <StorefrontPreview key={theme.layoutId} catalog={previewCatalog} />
        </div>
      </aside>
    </div>
  </div>;
}
