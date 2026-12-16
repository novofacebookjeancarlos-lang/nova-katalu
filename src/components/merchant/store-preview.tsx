import { UiIsland, PageHeader, Stack, Card, Button, InlineNotice } from "../../ui";
import { motion, useReducedMotion } from "motion/react";

import { useState } from "react";
import { ArrowUpRight, Check, Copy, Laptop, Monitor, Smartphone } from "lucide-react";
import { publicStoreDomain, storeAddress } from "../../lib/host-routing";
import type { Catalog } from "../../lib/catalog";
import { StorefrontPreview } from "./storefront-preview";


type Device = "desktop" | "tablet" | "mobile";
const devices = [
  { id: "desktop", label: "Desktop", icon: Monitor },
  { id: "tablet", label: "Tablet", icon: Laptop },
  { id: "mobile", label: "Celular", icon: Smartphone },
] as const;

export function StorePreview({ catalog }: { catalog: Catalog }) {
  const reduce=useReducedMotion();
  const [device, setDevice] = useState<Device>("desktop");
  const [feedback, setFeedback] = useState("");
  const path = storeAddress(catalog.slug, import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain);

  async function copyLink() {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("Link copiado. Compartilhe sua vitrine com seus clientes.");
    } catch {
      setFeedback(`Não foi possível copiar automaticamente. Use: ${url}`);
    }
  }

  return <UiIsland publicPreview={<StorefrontPreview catalog={catalog} device={device}/>}><Stack>
    <PageHeader title="Minha vitrine" description="Confira como seus produtos, banner e identidade visual aparecem antes de compartilhar." action={<a className="ui-button" data-variant="primary" href={path} target="_blank" rel="noopener noreferrer">Abrir vitrine <ArrowUpRight size={17} aria-hidden="true"/></a>}/>
    <Card><div className="pt-workspace-actions" role="group" aria-label="Largura da visualização">{devices.map(({id,label,icon:Icon})=><Button key={id} variant={device===id?"primary":"secondary"} aria-pressed={device===id} onClick={()=>setDevice(id)}><Icon size={17} aria-hidden="true"/>{label}</Button>)}</div>
    <div className="pt-workspace-actions"><span className="pt-entity-copy">{path}</span><Button onClick={()=>void copyLink()}>{feedback.startsWith("Link copiado")?<Check size={16} aria-hidden="true"/>:<Copy size={16} aria-hidden="true"/>}Copiar link</Button></div>{feedback&&<InlineNotice tone={feedback.startsWith("Link copiado")?"success":"info"}>{feedback}</InlineNotice>}</Card>
    <div className="pt-preview-stage"><motion.div layout={reduce?false:"size"} transition={reduce?{duration:0}:{type:"spring",bounce:.05,duration:.45}} className="pt-preview-frame" data-device={device}><div className="pt-preview-address" aria-hidden="true">{path}</div><slot name="public-preview"/></motion.div></div>
  </Stack></UiIsland>;
}
