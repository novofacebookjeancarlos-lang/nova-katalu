import { type ReactNode } from "react";
import { BrandLink } from "../brand-link";

const steps = [
  { start: 2, title: "Informações da loja" },
  { start: 3, title: "Identidade e aparência" },
  { start: 6, title: "Produtos e publicação" },
] as const;

/** Onboarding stage chrome based on owner-supplied Remote screenshots 10–19. */
export function OnboardingShell({ step, children }: { step: number; children: ReactNode }) {
  if (step >= 7) return <>{children}</>;
  const current = step >= 6 ? 2 : step >= 3 ? 1 : 0;
  return <div className="vr-onboarding-shell">
    <aside className="vr-onboarding-rail" aria-label="Etapas de configuração">
      <BrandLink />
      <div>
        <h2>Configure sua loja em poucos passos</h2>
        <ol className="vr-onboarding-steps">
          {steps.map((item, index) => <li key={item.start} data-active={index === current}
            aria-current={index === current ? "step" : undefined}>
            <span aria-hidden="true">{index < current ? "✓" : index + 1}</span>
            {item.title}
          </li>)}
        </ol>
      </div>
      <div className="vr-onboarding-rail-footer">
        <a href="/conta">Minha conta</a>
        <a href="/acesso?modo=recuperar">Alterar senha</a>
      </div>
    </aside>
    <div className="vr-onboarding-content">
      <div className="vr-onboarding-panel" data-wide={step >= 6}>{children}</div>
    </div>
  </div>;
}
