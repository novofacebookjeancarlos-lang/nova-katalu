import { MotionTabs } from "../../ui/vitrina/motion/selection";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { useState } from "react";
import { Palette, PlugZap, Truck, Settings } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Catalog, Theme } from "../../lib/catalog";
import { MerchantIntegrations } from "../../features/commerce/merchant-integrations";
import { MerchantShipping } from "../../features/storefront-checkout/merchant-shipping";
import { FooterSettingsEditor } from "./footer-settings";
import { Appearance } from "./appearance";
import "./settings.css";

export function MerchantSettings({ db, catalog, update, publish }: {
  db: SupabaseClient;
  catalog: Catalog;
  update: (change: Partial<Theme>) => void;
  publish: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"aparencia" | "configurar" | "integracoes" | "frete">("aparencia");
  const [saving,setSaving]=useState(false);
  const storefront = catalog.sales_mode === "storefront";
  const label=storefront?"Configurar loja virtual":"Configurar catálogo";

  return <div className="merchant-settings-page">
    <header className="merchant-settings-heading">
      <span className="merchant-settings-eyebrow">Sua loja</span>
      <h1>Configurações</h1>
      <p>Organize a aparência da vitrine e os serviços conectados ao seu negócio.</p>
    </header>
    {<MotionTabs label="Áreas de configuração" active={tab}>
      <button type="button" role="tab" aria-selected={tab === "aparencia"} tabIndex={tab === "aparencia" ? 0 : -1}
        aria-controls="settings-appearance" id="settings-tab-appearance"
        onClick={() => setTab("aparencia")}>
        <Palette size={17} aria-hidden="true" /> Aparência
      </button>
      <button type="button" role="tab" aria-selected={tab === "configurar"} tabIndex={tab === "configurar" ? 0 : -1} aria-controls="settings-config" id="settings-tab-config" onClick={()=>setTab("configurar")}><Settings size={17} aria-hidden="true"/> {label}</button>
      {storefront&&<><button type="button" role="tab" aria-selected={tab === "integracoes"} tabIndex={tab === "integracoes" ? 0 : -1}
        aria-controls="settings-integrations" id="settings-tab-integrations"
        onClick={() => setTab("integracoes")}>
        <PlugZap size={17} aria-hidden="true" /> Integrações
      </button>
      <button type="button" role="tab" aria-selected={tab === "frete"} tabIndex={tab === "frete" ? 0 : -1}
        aria-controls="settings-shipping" id="settings-tab-shipping"
        onClick={() => setTab("frete")}>
        <Truck size={17} aria-hidden="true" /> Frete e retirada
      </button></>}
    </MotionTabs>}
    <div id="settings-appearance" role="tabpanel"
      aria-labelledby="settings-tab-appearance" hidden={tab !== "aparencia"}>
      <Appearance db={db} catalog={catalog} update={update} publish={publish} />
    </div>
    <div id="settings-config" role="tabpanel" aria-labelledby="settings-tab-config" hidden={tab!=="configurar"}>
      <div className="store-config-header"><div><h2>{label}</h2><p>Gerencie os pagamentos exibidos, os canais de contato e as informações públicas.</p></div>
        <RippleButton type="button" disabled={saving} onClick={async()=>{setSaving(true);try{await publish();}finally{setSaving(false);}}}>{saving?<><span className="km-loading-ring" aria-hidden="true"/> Salvando…</>:"Salvar configurações"}</RippleButton></div>
      <FooterSettingsEditor catalogMode={!storefront} value={catalog.theme.settings?.footer} onChange={footer=>update({settings:{...catalog.theme.settings,footer}})} whatsapp={catalog.theme.whatsapp} onWhatsappChange={whatsapp=>update({whatsapp})}/>
    </div>
    {storefront && <div id="settings-integrations" role="tabpanel"
      aria-labelledby="settings-tab-integrations" hidden={tab !== "integracoes"}>
      <MerchantIntegrations db={db} storeId={catalog.id} />
    </div>}
    {storefront && <div id="settings-shipping" role="tabpanel"
      aria-labelledby="settings-tab-shipping" hidden={tab !== "frete"}>
      <MerchantShipping db={db} catalog={catalog} update={update} />
    </div>}
  </div>;
}
