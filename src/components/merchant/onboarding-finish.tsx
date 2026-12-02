import { ArrowRight } from "lucide-react";
import { money } from "../../lib/brand";
import { catalogMonthlyCents } from "../../features/platform-subscription/catalog-price";
import "./onboarding-finish.css";

export function OnboardingFinish({ salesMode, onEdit, onUseCatalog, saving }: {
  salesMode: "catalog" | "storefront";
  onEdit: () => void;
  onUseCatalog: () => void;
  saving: boolean;
}) {
  return <section className="onboarding-finish-intro" aria-labelledby="onboarding-finish-title">
    <h2 id="onboarding-finish-title">Ative seu catálogo</h2>
    {salesMode === "storefront" ? <>
      <p className="onboarding-finish-copy">A contratação da loja virtual ainda está indisponível.</p>
      <button type="button" disabled={saving} onClick={onUseCatalog}>Usar catálogo por WhatsApp</button>
    </> : <>
      <p className="onboarding-finish-copy">Catálogo por WhatsApp · <strong>{money(catalogMonthlyCents)}/mês</strong></p>
      <a className="onboarding-finish-cta" href="/checkout">
        Ativar assinatura <ArrowRight size={18} aria-hidden="true" />
      </a>
      <p className="onboarding-finish-note">Após o Pix, cadastre seus produtos em Produtos no painel.</p>
    </>}
    <button type="button" className="onboarding-finish-edit" disabled={saving} onClick={onEdit}>Trocar layout</button>
  </section>;
}
