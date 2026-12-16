import { useState, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./foundation.css?inline";
/** The new CSS is loaded only inside a shadow tree. Legacy rules (even !important)
 * cannot address its descendants. Native dialogs remain in the same tree.
 * Existing production routes must not mount this until their migration is approved. */
export function UiIsland({children,publicPreview}:{children:ReactNode;publicPreview?:ReactNode}){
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
  return <div ref={host} data-ui-island="v1">{target&&publicPreview&&<div slot="public-preview">{publicPreview}</div>}{!target&&<div className="pt-boot-placeholder" role="status" aria-label="Carregando conteúdo"><span aria-hidden="true"/><span aria-hidden="true"/><span aria-hidden="true"/></div>}{target&&createPortal(children,target)}</div>;
}
