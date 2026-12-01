import { useState } from "react";
import { Palette, PlugZap } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Catalog, Theme } from "../../lib/catalog";
import { MerchantIntegrations } from "../../features/commerce/merchant-integrations";
import { Appearance } from "./appearance";
import "./settings.css";

export function MerchantSettings({ db, catalog, update, publish }: {
  db: SupabaseClient;
  catalog: Catalog;
  update: (change: Partial<Theme>) => void;
  publish: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"aparencia" | "integracoes">("aparencia");
  const storefront = catalog.sales_mode === "storefront";

  return <div className="merchant-settings-page">
    <header className="merchant-settings-heading">
      <span className="merchant-settings-eyebrow">Sua loja</span>
      <h1>Configurações</h1>
      <p>Organize a aparência da vitrine e os serviços conectados ao seu negócio.</p>
    </header>
    {storefront && <div className="merchant-settings-tabs" role="tablist" aria-label="Áreas de configuração">
      <button type="button" role="tab" aria-selected={tab === "aparencia"}
        aria-controls="settings-appearance" id="settings-tab-appearance"
        onClick={() => setTab("aparencia")}>
        <Palette size={17} aria-hidden="true" /> Aparência
      </button>
      <button type="button" role="tab" aria-selected={tab === "integracoes"}
        aria-controls="settings-integrations" id="settings-tab-integrations"
        onClick={() => setTab("integracoes")}>
        <PlugZap size={17} aria-hidden="true" /> Integrações
      </button>
    </div>}
    <div id="settings-appearance" role={storefront ? "tabpanel" : undefined}
      aria-labelledby={storefront ? "settings-tab-appearance" : undefined} hidden={storefront && tab !== "aparencia"}>
      <Appearance db={db} catalog={catalog} update={update} publish={publish} />
    </div>
    {storefront && <div id="settings-integrations" role="tabpanel"
      aria-labelledby="settings-tab-integrations" hidden={tab !== "integracoes"}>
      <MerchantIntegrations db={db} storeId={catalog.id} />
    </div>}
  </div>;
}
