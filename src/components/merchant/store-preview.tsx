import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { motion, useReducedMotion } from "motion/react";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { useState } from "react";
import { ArrowUpRight, Check, Copy, Laptop, Monitor, Smartphone } from "lucide-react";
import { publicStoreDomain, storeAddress } from "../../lib/host-routing";
import type { Catalog } from "../../lib/catalog";
import { StorefrontPreview } from "./storefront-preview";
import "./store-preview.css";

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

  return <div className="store-preview">
    <header className="store-preview-head">
      <div>
        <span className="store-preview-eyebrow">Minha vitrine</span>
        <h1>Veja sua loja pelos olhos do cliente</h1>
        <p>Confira como seus produtos, banner e identidade visual aparecem antes de compartilhar.</p>
      </div>
      <a href={path} target="_blank" rel="noopener noreferrer" className="store-preview-open">
        Abrir vitrine <ArrowUpRight size={17} aria-hidden="true" />
      </a>
    </header>
    <div className="store-preview-toolbar">
      <div className="store-preview-devices vitrina-segments" role="group" aria-label="Largura da visualização">
        <AnimatedBackground activeId={device}>{devices.map(({ id, label, icon: Icon }) => <button key={id} data-id={id} type="button"
          aria-pressed={device === id} onClick={() => setDevice(id)}>
          <Icon size={17} aria-hidden="true" />{label}
        </button>)}</AnimatedBackground>
      </div>
      <div className="store-preview-link">
        <span title={path}>{path}</span>
        <RippleButton type="button" onClick={() => void copyLink()}>
          {feedback.startsWith("Link copiado") ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          Copiar link
        </RippleButton>
      </div>
    </div>
    {feedback && <p className="store-preview-feedback" role="status">{feedback}</p>}
    <div className="store-preview-stage" data-device={device}>
      <motion.div layout={reduce?false:"size"} transition={reduce?{duration:0}:{type:"spring",bounce:.05,duration:.45}} className="store-preview-frame">
        <div className="store-preview-browser" aria-hidden="true">
          <span className="store-preview-dots"><i /><i /><i /></span>
          <span>{path}</span>
        </div>
        <StorefrontPreview catalog={catalog} device={device}/>
      </motion.div>
    </div>
  </div>;
}
