import { ArrowUpRight } from "lucide-react";
import { useId,useState } from "react";
import { legacyLayoutIds,premiumLayoutIds, themeNames, type LayoutId } from "../../features/storefront/config/defaults";
import { Button,Choice } from "../../ui";
import type { Theme } from "../../lib/catalog";
export function ThemePicker({theme,update,scope}:{theme:Theme;update:(values:Partial<Theme>)=>void;scope?:"premium"|"legacy"}){
 const selected:LayoutId=theme.layoutId??"classico",id=useId();
 const [premium,setPremium]=useState(premiumLayoutIds.some(id=>id===selected));
 return <fieldset className="pt-editor-fieldset"><legend className="pt-editor-legend">Layout da vitrine</legend>
 {!scope&&<div className="pt-editor-order-actions" role="group" aria-label="Tipos de layout"><Button type="button" variant={premium?"secondary":"primary"} aria-pressed={!premium} onClick={()=>setPremium(false)}>Layouts atuais</Button><Button type="button" variant={premium?"primary":"secondary"} aria-pressed={premium} onClick={()=>setPremium(true)}>Layout Premium</Button></div>}
 <div className="pt-editor-layout-grid">{((scope?scope==="premium":premium)?premiumLayoutIds:legacyLayoutIds).map(layout=><div className="pt-editor-layout-option" key={layout} data-selected={selected===layout}>
 {layout==="premium-showroom"?<img className="pt-editor-layout-image" src="/store-demos/premium-showroom/preview.svg" width={960} height={600} alt="Arara streetwear e futebol" loading="lazy"/>:layout==="premium-masculino"?<img className="pt-editor-layout-image" src="/store-demos/premium-masculino/preview.webp" width={960} height={600} alt="Expositor de moda masculina" loading="lazy"/>:<img className="pt-editor-layout-image" src={`/landing/${layout}.webp`} width={960} height={600} alt="" loading="lazy"/>}
 <Choice kind="radio" name={id} checked={selected===layout} onChange={()=>update({layoutId:layout})} label={themeNames[layout]}/><a className="pt-editor-demo" href={`/loja/~${layout}`} target="_blank" rel="noopener noreferrer" aria-label={`Ver demo de ${themeNames[layout]}`}>Ver demo <ArrowUpRight className="pt-editor-icon" aria-hidden="true"/></a>{layout==="premium-showroom"&&<a className="pt-editor-demo" href="/loja/~futebol" target="_blank" rel="noopener noreferrer">Demo futebol <ArrowUpRight className="pt-editor-icon" aria-hidden="true"/></a>}</div>)}</div></fieldset>;
}
