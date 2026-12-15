import { PreviewImage } from "../../features/security-foundation/private-preview";
import { LayoutOptions } from "./layout-options";
import { StorefrontTypePicker } from "./storefront-type-picker";
import { StorefrontPreview } from "./storefront-preview";
import { getStoreDemo } from "../../features/storefront/demo/catalogs";
import { ThemePicker } from "./theme-picker";
import { StorefrontSettingsEditor } from "./storefront-settings";
import { PublishAction } from "./publish-action";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Eye, Image, LayoutGrid, Palette, Store, Upload, Monitor, Smartphone } from "lucide-react";
import { type Catalog, type Theme } from "../../lib/catalog";
import { MediaField } from "../media-field";
import { PaletteEditor } from "./palette-editor";
import { BannerManager } from "./banner-manager";
import { Vitrine2SectionsEditor } from "./vitrine2-sections-editor";
import { ClassicoSectionsEditor } from "./classico-sections-editor";
import type { Category } from "./types";
import type { UpdateLayoutSettings } from "./layout-settings-patch";
import "./appearance.css";

export function Appearance({ db, catalog, categories=[], refresh=async()=>{}, update, updateLayout, publish, revision, saving=false }: {
  db: SupabaseClient;
  catalog: Catalog;
  update: (values: Partial<Theme>) => void;
  updateLayout: UpdateLayoutSettings;
  publish: () => Promise<boolean>;
  revision?:string;
  saving?:boolean;
  categories?:Category[];
  refresh?:()=>Promise<void>;
}) {
  const { theme } = catalog;
  const [uploading, setUploading] = useState<string[]>([]);
  const [categoryOverrides, setCategoryOverrides] = useState<Record<string, string | null>>({});
  const reduce=useReducedMotion();
  const [view, setView] = useState<"desktop" | "mobile">("mobile");
  const updateUpload = (area: string, busy: boolean) =>
    setUploading(current => busy ? [...current, area] : current.filter(item => item !== area));
  const previewCovers: Record<string,string> = { ...catalog.categoryPhotos };
  for (const [name,cover] of Object.entries(categoryOverrides)) {
    if (cover) previewCovers[name]=cover;
    else delete previewCovers[name];
  }
  const previewCatalog = { ...catalog, categoryPhotos: previewCovers,
    products: catalog.products.length ? catalog.products :
    getStoreDemo(`~${theme.layoutId}`)?.products ?? [] };

  return <div className="appearance" id="configuracao">
    <header className="appearance-heading">
      <div><h1>Aparência</h1><p>Personalize a identidade visual e o layout da sua vitrine.</p></div>
      <PublishAction revision={revision??JSON.stringify(theme)} publish={publish} label="Publicar alterações" disabled={saving||uploading.length>0||!theme.name.trim()}/>
    </header>
    <div className="appearance-grid" data-device={view}>
      <div className="appearance-sections"><nav className="appearance-index" aria-label="Seções de aparência">{[["edit-layout","Layout"],["edit-brand","Logo e banners"],["edit-style","Estilo"],...(theme.layoutId==="classico"?[["edit-classic-sections","Seções e categorias"]]:[]),...(theme.layoutId==="vitrine2"?[["edit-v2-sections","Editar página V2"]]:[]),["edit-data","Dados da loja"]].map(([id,label])=><button type="button" key={id} onClick={()=>document.getElementById(id)?.scrollIntoView({behavior:reduce?"auto":"smooth",block:"start"})}>{label}</button>)}</nav>
        <section className="appearance-card" id="edit-layout">
          <h2><LayoutGrid aria-hidden="true" /> Layout da loja</h2>
          <p>Escolha como seus produtos aparecem na vitrine.</p>
          <ThemePicker theme={theme} update={update} catalog={catalog} />
          {theme.layoutId==="vitrine2" && <div className="v2-editor-jump">
            <strong>Vitrine V2 selecionada</strong>
            <button type="button" className="appearance-quiet"
              onClick={()=>document.getElementById("edit-v2-sections")?.scrollIntoView({behavior:reduce?"auto":"smooth",block:"start"})}>
              Editar banners e seções da página
            </button>
          </div>}
        </section>
        {theme.layoutId==="vitrine2" && <Vitrine2SectionsEditor
          db={db} catalog={catalog} categories={categories} updateLayout={updateLayout}
          refresh={refresh} overrides={categoryOverrides}
          onCoverChanged={(name,photo)=>setCategoryOverrides(previous=>({...previous,[name]:photo}))}
          onUploadChange={updateUpload} publish={publish}
          saving={saving} uploading={uploading.length>0}/>}
        <section className="appearance-card" id="edit-brand">
          <h2><Image aria-hidden="true" /> Logo e banners</h2>
          <p>{theme.layoutId==="vitrine2"?"Banners independentes para desktop e celular, inclusive no meio da home.":"Imagens exibidas no topo da vitrine."}</p>
          <div className="appearance-upload" data-area="logo">
            <div className="appearance-image">{theme.logo ? <PreviewImage src={theme.logo} alt="Logo atual" /> : <Image size={24} aria-hidden="true" />}</div>
            <MediaField db={db} shop={catalog.id} area="logo"
              label={<><Upload size={16} aria-hidden="true" /> Enviar logo</>}
              onUploadChange={busy => updateUpload("logo", busy)}
              onUploaded={([url]) => update({ logo: url })} />
            {theme.logo && <button className="appearance-quiet" type="button" onClick={() => update({ logo: undefined })}>Remover logo</button>}
          </div>
          {theme.layoutId==="vitrine2"
            ? <p>Os banners do topo, do meio e do final estão em <strong>Editar a página da Vitrine V2</strong>, logo abaixo da seleção do layout. Configure computador e celular separadamente.</p>
            : <BannerManager db={db} shop={catalog.id} theme={theme} update={update} onUploadChange={busy=>updateUpload("banners",busy)}/>}
          <p className="appearance-media-publish-note" role="note">
            Imagens enviadas aparecem na prévia. Para atualizar a loja pública,
            salve e publique as alterações. O envio sozinho não publica.
          </p>
          <PublishAction revision={revision??JSON.stringify(theme)} publish={publish}
            label="Salvar e publicar imagens"
            disabled={saving||uploading.length>0||!theme.name.trim()}/>
        </section>
        <section className="appearance-card" id="edit-style">
          <h2><Palette aria-hidden="true" /> Cores da vitrine</h2>
          <p>Escolha uma paleta ou ajuste cada cor. As cores acompanham a loja ao trocar de layout.</p>
          <StorefrontTypePicker theme={theme} update={update} />
          <PaletteEditor theme={theme} update={update} />
        </section>
        <LayoutOptions theme={theme} updateLayout={updateLayout} />
        {theme.layoutId==="classico" && <ClassicoSectionsEditor
          db={db} catalog={catalog} categories={categories} updateLayout={updateLayout}
          refresh={refresh} overrides={categoryOverrides}
          onCoverChanged={(name,photo)=>setCategoryOverrides(previous=>({...previous,[name]:photo}))}
          onUploadChange={updateUpload}/>}

        <StorefrontSettingsEditor mode={catalog.sales_mode} settings={theme.settings} onChange={settings => update({ settings })} />
        <section className="appearance-card" id="edit-data">
          <h2><Store aria-hidden="true" /> Dados da loja</h2>
          <p>{catalog.sales_mode === "storefront" ? "Loja Virtual" : "Catálogo por WhatsApp"}</p>
          <div className="form-grid">
            <label>Nome<input value={theme.name} onChange={e => update({ name: e.target.value })} /></label>
            <label>Segmento<input value={theme.segment ?? ""} onChange={e => update({ segment: e.target.value })} /></label>
          </div>
        </section>
      </div>
      <aside className="appearance-card appearance-preview" aria-labelledby="appearance-preview-title">
        <h2 id="appearance-preview-title"><Eye aria-hidden="true" /> Prévia da vitrine</h2>
        <p className="appearance-preview-note"><span/> Prévia das alterações · não publica automaticamente</p>
        <div className="appearance-devices vitrina-segments" aria-label="Formato da prévia" role="group">
          <AnimatedBackground activeId={view}>{(["mobile","desktop"] as const).map(device=><button key={device} type="button" data-id={device} aria-pressed={view===device} onClick={()=>setView(device)}>{device==="mobile"?<Smartphone size={16}/>:<Monitor size={16}/>} {device==="mobile"?"Celular":"Desktop"}</button>)}</AnimatedBackground>
        </div>
        <motion.div layout={reduce?false:"size"} transition={reduce?{duration:0}:{type:"spring",bounce:.06,duration:.4}} className="appearance-preview-window" data-view={view} aria-label={`Prévia em formato ${view==="mobile"?"celular":"desktop"}`}>
          <StorefrontPreview key={theme.layoutId} catalog={previewCatalog} device={view}/>
        </motion.div>
      </aside>
    </div>
  </div>;
}
