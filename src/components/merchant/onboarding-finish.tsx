import { motion,useReducedMotion } from "motion/react";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { ArrowRight,CheckCircle2,ShieldCheck,LayoutTemplate,AlertCircle } from "lucide-react";
import { money } from "../../lib/brand";
import { catalogMonthlyCents } from "../../features/platform-subscription/catalog-price";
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
    {personalizedPreviewEnabled && <p>As opções de ativação abaixo ainda usam o plano vigente.</p>}
    {salesMode === "storefront" ? <>
      <p className="onboarding-finish-copy">A contratação da loja virtual ainda está indisponível.</p>
      <RippleButton type="button" disabled={saving} onClick={onUseCatalog}>Usar catálogo por WhatsApp</RippleButton>
    </> : <>
      <p className="onboarding-finish-copy">Catálogo por WhatsApp · <strong>{money(catalogMonthlyCents)}/mês</strong></p>
      <a className="onboarding-finish-cta" href="/checkout">
        Ativar assinatura <ArrowRight size={18} aria-hidden="true" />
      </a>
      <p className="onboarding-finish-note"><ShieldCheck size={16} aria-hidden="true"/> Após o Pix, cadastre seus produtos em Produtos no painel.</p>
    </>}
    <button type="button" className="onboarding-finish-edit" disabled={saving} onClick={onEdit}><LayoutTemplate size={15} aria-hidden="true"/> Trocar layout</button>
  </motion.section>;
}
