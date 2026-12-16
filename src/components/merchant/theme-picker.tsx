import { ArrowUpRight } from "lucide-react";
import { useId } from "react";
import { storefrontIds, themeNames, type LayoutId } from "../../features/storefront/config/defaults";
import { Choice } from "../../ui";
import type { Theme } from "../../lib/catalog";
export function ThemePicker({theme,update}:{theme:Theme;update:(values:Partial<Theme>)=>void}){
 const selected:LayoutId=theme.layoutId??"classico",id=useId();
 return <fieldset className="pt-editor-fieldset"><legend className="pt-editor-legend">Layout da vitrine</legend><div className="pt-editor-layout-grid">{storefrontIds.map(layout=><div className="pt-editor-layout-option" key={layout} data-selected={selected===layout}><img className="pt-editor-layout-image" src={`/landing/${layout}.webp`} width={960} height={600} alt="" loading="lazy"/><Choice kind="radio" name={id} checked={selected===layout} onChange={()=>update({layoutId:layout})} label={themeNames[layout]}/><a className="pt-editor-demo" href={`/loja/~${layout}`} target="_blank" rel="noopener noreferrer" aria-label={`Ver demo de ${themeNames[layout]}`}>Ver demo <ArrowUpRight className="pt-editor-icon" aria-hidden="true"/></a></div>)}</div></fieldset>;
}
