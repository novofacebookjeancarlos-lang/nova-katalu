import { useState, type KeyboardEvent } from "react";
import { Palette, PlugZap, Truck, Settings } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Catalog, Theme } from "../../lib/catalog";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { PublishAction } from "./publish-action";
import { MerchantIntegrations } from "../../features/commerce/merchant-integrations";
import { MerchantShipping } from "../../features/storefront-checkout/merchant-shipping";
import { FooterSettingsEditor } from "./footer-settings";
import { Appearance } from "./appearance";
import "./settings.css";

const tabs = [
  {id:"aparencia",dom:"appearance",label:"Aparência",icon:Palette},
  {id:"configurar",dom:"config",label:"Configurar catálogo",icon:Settings},
  {id:"integracoes",dom:"integrations",label:"Integrações",icon:PlugZap},
  {id:"frete",dom:"shipping",label:"Frete e retirada",icon:Truck},
] as const;
type Tab=(typeof tabs)[number]["id"];
export function MerchantSettings({ db, catalog, update, publish, saving=false }: {
  db: SupabaseClient; catalog: Catalog; update:(change:Partial<Theme>)=>void; publish:()=>Promise<boolean>; saving?:boolean;
}) {
  const [tab,setTab]=useState<Tab>("aparencia");
  const storefront=catalog.sales_mode==="storefront";
  const label=storefront?"Configurar loja virtual":"Configurar catálogo";
  const visible=storefront?tabs:tabs.slice(0,2);
  const reduce=useReducedMotion();
  function keyboard(event:KeyboardEvent<HTMLDivElement>){
    const index=visible.findIndex(item=>item.id===tab);
    const next=event.key==="ArrowRight"?(index+1)%visible.length:event.key==="ArrowLeft"?(index+visible.length-1)%visible.length:event.key==="Home"?0:event.key==="End"?visible.length-1:-1;
    if(next<0)return;
    event.preventDefault();setTab(visible[next].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
  }
  return <div className="merchant-settings-page">
    <header className="merchant-settings-heading"><span className="merchant-settings-eyebrow">Minha loja</span><h1>Configurações</h1><p>Personalize a vitrine e configure como seu negócio recebe pedidos.</p></header>
    <div className="merchant-settings-tabs vitrina-segments" role="tablist" aria-label="Áreas de configuração" onKeyDown={keyboard}>
      <AnimatedBackground activeId={tab}>{visible.map(({id,dom,label:caption,icon:Icon})=><button key={id} data-id={id} type="button" role="tab" id={"settings-tab-"+dom} aria-controls={"settings-"+dom} aria-selected={tab===id} tabIndex={tab===id?0:-1} onClick={()=>setTab(id)}><Icon size={17} aria-hidden="true"/>{id==="configurar"?label:caption}</button>)}</AnimatedBackground>
    </div>
    {visible.map(({id,dom})=><motion.div key={id} id={"settings-"+dom} role="tabpanel" aria-labelledby={"settings-tab-"+dom} hidden={tab!==id} initial={false} animate={tab===id?{opacity:1,y:0}:{opacity:0,y:reduce?0:9}} transition={{duration:reduce?0:.22}}>
      {id==="aparencia"?<Appearance db={db} catalog={catalog} update={update} publish={publish} saving={saving}/>:
      id==="configurar"?<><div className="store-config-header"><div><h2>{label}</h2><p>Pagamento, recebimento, contatos e políticas da sua loja.</p></div><PublishAction revision={JSON.stringify(catalog.theme)} disabled={saving} publish={publish} label="Salvar configurações"/></div>
      <FooterSettingsEditor catalogMode={!storefront} value={catalog.theme.settings?.footer} onChange={footer=>update({settings:{...catalog.theme.settings,footer}})} whatsapp={catalog.theme.whatsapp} onWhatsappChange={whatsapp=>update({whatsapp})}/></>:
      id==="integracoes"?<MerchantIntegrations db={db} storeId={catalog.id}/>:
      <MerchantShipping db={db} catalog={catalog} update={update}/>}
    </motion.div>)}
  </div>;
}
