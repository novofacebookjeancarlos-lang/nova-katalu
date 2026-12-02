import type { Theme } from "../../lib/catalog";
import { ThemePicker } from "./theme-picker";
import "./onboarding-steps.css";

export function OnboardingSteps({ theme, saving, update, onNext }: {
  theme: Theme;
  saving: boolean;
  update: (change: Partial<Theme>) => void;
  onNext: () => void;
}) {
  return <section className="card shop-settings onboarding-step onboarding-layout-step" aria-labelledby="onboarding-step-title">
    <h2 id="onboarding-step-title">Escolha um layout</h2>
    <p className="remote-onboarding-copy">Escolha um modelo e confira a prévia da sua loja.</p>
    <ThemePicker theme={theme} update={update} />
    <div className="onboarding-actions">
      <button type="button" disabled={saving} onClick={onNext}>
        {saving ? "Salvando…" : "Continuar para assinatura"}
      </button>
    </div>
  </section>;
}
