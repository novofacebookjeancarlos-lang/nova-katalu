import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import "./onboarding-finish.css";

export function OnboardingFinish({ subscriptionActive, salesMode }: {
  subscriptionActive: boolean;
  salesMode: "catalog" | "storefront";
}) {
  return <section className="onboarding-finish-intro" aria-labelledby="onboarding-finish-title">
    <span className="onboarding-finish-step">Última etapa · 5 de 5</span>
    <div className="onboarding-finish-icon"><CheckCircle2 size={25} strokeWidth={1.8} aria-hidden="true" /></div>
    <h2 id="onboarding-finish-title">
      {subscriptionActive ? "Tudo pronto para começar" : "Sua loja está configurada"}
    </h2>
    <p className="onboarding-finish-copy">
      {subscriptionActive
        ? "Agora você pode cadastrar seu primeiro produto e preparar a publicação."
        : "Salvamos suas escolhas. O próximo passo é ativar seu plano para cadastrar produtos e publicar sua vitrine."}
    </p>
    {!subscriptionActive && <>
      <div className="onboarding-finish-summary">
        <CheckCircle2 size={18} aria-hidden="true" />
        <span>Configuração básica concluída</span>
        <span className="onboarding-finish-plan">
          {salesMode === "storefront" ? "Loja virtual" : "Catálogo por WhatsApp"}
        </span>
      </div>
      {salesMode === "storefront" ? <div className="onboarding-finish-unavailable" role="status">
        <ShieldCheck size={18} aria-hidden="true" />
        A contratação da loja virtual será liberada após a homologação do checkout e frete.
      </div> : <a className="onboarding-finish-cta" href="/checkout">
        Escolher assinatura <ArrowRight size={18} aria-hidden="true" />
      </a>}
      <p className="onboarding-finish-note">
        Sua vitrine ainda não está publicada. Você pode voltar e ajustar a configuração.
      </p>
    </>}
  </section>;
}
