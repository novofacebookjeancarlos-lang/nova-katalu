import { createContext, useContext, useState, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PendingLines } from "../components/page-pending";
import styles from "./foundation.css?inline";
/** The new CSS is loaded only inside a shadow tree. Legacy rules (even !important)
 * cannot address its descendants. Native dialogs remain in the same tree.
 * Existing production routes must not mount this until their migration is approved. */
export const MerchantFoundationContext=createContext(false);
export function UiIsland({children,publicPreview}:{children:ReactNode;publicPreview?:ReactNode}){
  const merchant=useContext(MerchantFoundationContext);
  const host=useRef<HTMLDivElement>(null);
  const [target,setTarget]=useState<HTMLDivElement|null>(null);
  useLayoutEffect(()=>{
    const node=host.current;if(!node)return;
    const root=node.shadowRoot??node.attachShadow({mode:"open"});
    let target=root.querySelector<HTMLDivElement>(".ui-root");
    if(!target){
      const sheet=document.createElement("style");sheet.textContent=styles;
      target=document.createElement("div");target.className="ui-root";
      root.append(sheet,target);
    }
    setTarget(target);
  },[]);
  return <div ref={host} data-ui-island="v1">{target&&publicPreview&&<div slot="public-preview">{publicPreview}</div>}{!target&&(merchant?<div className="ui-root ui-island-pending" role="status" aria-label="Carregando conteúdo" aria-busy="true">{[0,1,2].map(n=><span className="ui-skeleton" key={n} aria-hidden="true"/>)}</div>:<PendingLines/>)}{target&&createPortal(children,target)}</div>;
}
