import { motion,useReducedMotion } from "motion/react";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { ArrowRight,CheckCircle2,ShieldCheck,LayoutTemplate,AlertCircle } from "lucide-react";


import "./onboarding-finish.css";
import { PlanBuilderCard, personalizedPreviewEnabled, selectionForMode } from "../../features/platform-subscription/personalized-pricing";

export function OnboardingFinish({ salesMode, onEdit, onUseCatalog, saving }: {
  salesMode: "catalog" | "storefront";
  onEdit: () => void;
  onUseCatalog: () => void;
  saving: boolean;
}) {
  const reduce=useReducedMotion();
  return <motion.section initial={reduce?false:{y:12}} animate={{y:0}} transition={{duration:reduce?0:.35}} className="onboarding-finish-intro" aria-labelledby="onboarding-finish-title">
    <div className="onboarding-stage-indicator"><span><CheckCircle2 size={15}/> Sua marca</span><span><CheckCircle2 size={15}/> Layout</span><span aria-current="step">Assinatura</span></div>
    <span className="onboarding-finish-icon" aria-hidden="true">{salesMode==="storefront"?<AlertCircle size={29}/>:<CheckCircle2 size={29}/>}</span>
    <h2 id="onboarding-finish-title">Ative seu catálogo</h2>
    {personalizedPreviewEnabled && <PlanBuilderCard initialSelection={selectionForMode(salesMode === "storefront" ? "loja" : "catalogo")}/>}

    <p className="onboarding-finish-copy">Confira sua modalidade e escolha os limites na página Meu plano.</p>
    <a className="onboarding-finish-cta" href="/checkout">Continuar para meu plano <ArrowRight size={18} aria-hidden="true"/></a>
    <p className="onboarding-finish-note"><ShieldCheck size={16} aria-hidden="true"/> O acesso será confirmado pelo servidor.</p>
    {salesMode==="storefront"&&<RippleButton type="button" disabled={saving} onClick={onUseCatalog}>Usar catálogo por WhatsApp</RippleButton>}
    <button type="button" className="onboarding-finish-edit" disabled={saving} onClick={onEdit}><LayoutTemplate size={15} aria-hidden="true"/> Trocar layout</button>
  </motion.section>;
}
