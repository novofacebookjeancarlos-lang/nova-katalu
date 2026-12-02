import { ArrowRight,LoaderCircle,LayoutTemplate,CheckCircle2 } from "lucide-react";
import { motion,useReducedMotion } from "motion/react";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import type { Theme } from "../../lib/catalog";
import { ThemePicker } from "./theme-picker";
import "./onboarding-steps.css";

export function OnboardingSteps({ theme, saving, update, onNext }: {
  theme: Theme;
  saving: boolean;
  update: (change: Partial<Theme>) => void;
  onNext: () => void;
}) {
  const reduce=useReducedMotion();
  return <motion.section initial={reduce?false:{y:12}} animate={{y:0}} transition={{duration:reduce?0:.35}} className="card shop-settings onboarding-step onboarding-layout-step" aria-labelledby="onboarding-step-title">
    <div className="onboarding-stage-indicator"><span><CheckCircle2 size={15}/> Sua marca</span><span aria-current="step"><LayoutTemplate size={15}/> Layout</span><span>Assinatura</span></div>
    <h2 id="onboarding-step-title">Escolha um layout</h2>
    <p className="remote-onboarding-copy">Escolha um modelo e confira a prévia da sua loja.</p>
    <ThemePicker theme={theme} update={update} />
    <div className="onboarding-actions">
      <RippleButton type="button" disabled={saving} onClick={onNext}>
        {saving?<><LoaderCircle size={17} className="onboarding-spin"/> Salvando…</>:<>Continuar para assinatura <ArrowRight size={17}/></>}
      </RippleButton>
    </div>
  </motion.section>;
}
