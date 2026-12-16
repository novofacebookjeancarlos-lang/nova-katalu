import { useEffect, useState, type KeyboardEvent } from "react";
import { Palette, Settings } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Catalog, Theme, SalesMode } from "../../lib/catalog";
import type { Category } from "./types";
import type { UpdateLayoutSettings } from "./layout-settings-patch";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { PublishAction } from "./publish-action";
import { FooterSettingsEditor } from "./footer-settings";
import { Appearance } from "./appearance";
import "./settings.css";

const tabs = [
  {id:"aparencia",dom:"appearance",label:"Aparência",icon:Palette},
  {id:"configurar",dom:"config",label:"Dados e contatos",icon:Settings},
] as const;
type Tab=(typeof tabs)[number]["id"];
export function MerchantSettings({ db, catalog, categories=[], refresh, update, updateLayout, publish, save, dirty, loading, loadFailed, revision, saving=false }: {
  db: SupabaseClient; catalog: Catalog; categories?:Category[]; refresh?:()=>Promise<void>; update:(change:Partial<Theme>)=>void; updateLayout:UpdateLayoutSettings; publish:()=>Promise<boolean>; save:()=>Promise<boolean>; dirty:boolean; loading:boolean; loadFailed:boolean; revision?:string; saving?:boolean;
}) {
  const [tab,setTab]=useState<Tab>("aparencia");
  const visible=tabs;
  const reduce=useReducedMotion();
  function keyboard(event:KeyboardEvent<HTMLDivElement>){
    const index=visible.findIndex(item=>item.id===tab);
    const next=event.key==="ArrowRight"?(index+1)%visible.length:event.key==="ArrowLeft"?(index+visible.length-1)%visible.length:event.key==="Home"?0:event.key==="End"?visible.length-1:-1;
    if(next<0)return;
    event.preventDefault();setTab(visible[next].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
  }
  return <div className="merchant-settings-page">
    <header className="merchant-settings-heading" hidden={tab==="aparencia"}><span className="merchant-settings-eyebrow">Catálogo e loja virtual</span><h1>Configurações gerais</h1><p>Aparência, contatos, redes sociais e políticas compartilhadas entre as modalidades.</p></header>
    <div className="merchant-settings-tabs vitrina-segments" role="tablist" aria-label="Áreas de configuração" onKeyDown={keyboard}>
      <AnimatedBackground activeId={tab}>{visible.map(({id,dom,label:caption,icon:Icon})=><button key={id} data-id={id} type="button" role="tab" id={"settings-tab-"+dom} aria-controls={"settings-"+dom} aria-selected={tab===id} tabIndex={tab===id?0:-1} onClick={()=>setTab(id)}><Icon size={17} aria-hidden="true"/>{caption}</button>)}</AnimatedBackground>
    </div>
    {visible.map(({id,dom})=><motion.div key={id} id={"settings-"+dom} role="tabpanel" aria-labelledby={"settings-tab-"+dom} hidden={tab!==id} initial={false} animate={tab===id?{opacity:1,y:0}:{opacity:0,y:reduce?0:9}} transition={{duration:reduce?0:.22}}>
      {id==="aparencia"?<Appearance db={db} catalog={catalog} categories={categories} refresh={refresh} update={update} updateLayout={updateLayout} publish={publish} save={save} dirty={dirty} loading={loading} loadFailed={loadFailed} revision={revision} saving={saving}/>:
      <><div className="store-config-header"><div><h2>Dados e informações da empresa</h2><p>Contatos e políticas utilizados em ambas as modalidades.</p></div><PublishAction revision={revision??JSON.stringify(catalog.theme)} disabled={saving} publish={publish} label="Salvar configurações"/></div>
      <FooterSettingsEditor scope="general" value={catalog.theme.settings?.footer} onChange={footer=>update({settings:{...catalog.theme.settings,footer}})} whatsapp={catalog.theme.whatsapp} onWhatsappChange={whatsapp=>update({whatsapp})}/></>}
    </motion.div>)}
  </div>;
}

export function SalesSettings({db,catalog,mode,update,publish,revision,saving=false}:{db?:SupabaseClient;catalog:Catalog;mode:SalesMode;update:(change:Partial<Theme>)=>void;publish:()=>Promise<boolean>;revision?:string;saving?:boolean}){
 const active=(catalog.sales_mode??"catalog")===mode;
 const [checkoutMode,setCheckoutMode]=useState<string|null>(null);
 useEffect(()=>{if(!db||mode!=="storefront")return;const controller=new AbortController();setCheckoutMode(null);void db.from("stores").select("checkout_delivery_mode").eq("id",catalog.id).abortSignal(controller.signal).single().then(({data,error})=>{if(!controller.signal.aborted&&!error)setCheckoutMode(data.checkout_delivery_mode);});return ()=>controller.abort();},[db,catalog.id,mode]);
 const manual=mode==="catalog"||checkoutMode==="whatsapp";
 return <div className="merchant-settings-page">
 <div className="store-config-header"><div><h2>{manual?"Pagamento e recebimento pelo WhatsApp":"Meios de pagamento da loja virtual"}</h2><p>{manual?"Defina como o cliente pede e recebe pelo catálogo.":"Gerencie a apresentação das formas de pagamento; o checkout depende do Mercado Pago."}</p></div>{active&&<PublishAction revision={revision??JSON.stringify(catalog.theme)} disabled={saving} publish={publish} label="Salvar configurações"/>}</div>
 {active?<FooterSettingsEditor scope="sales" catalogMode={manual} value={catalog.theme.settings?.footer} onChange={footer=>update({settings:{...catalog.theme.settings,footer}})} whatsapp={catalog.theme.whatsapp} onWhatsappChange={whatsapp=>update({whatsapp})}/>:<div className="vt-surface" style={{padding:20}}><h3>Modalidade não ativa</h3><p>Esta configuração pertence a outra modalidade.</p></div>}
 </div>;
}
