import { useEffect, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { BrandLink } from "../../components/brand-link";
import { PlanBuilderCard, personalizedPreviewEnabled } from "./personalized-pricing";
import { formatBillingMoney, type PlanOption } from "./plan-account";
import "../../styles/merchant-plan.css";
import "../auth/access.css";
import "./public-plans.css";

export function PublicPlans({ domain }: { domain: string }) {
  const [plans, setPlans] = useState<PlanOption[]>();
  const [failed, setFailed] = useState(false);
  const [commercial,setCommercial]=useState(false),[trial,setTrial]=useState(false);
  const app = `https://app.${domain}/`;

  useEffect(() => {
    if (personalizedPreviewEnabled) return;
    const controller = new AbortController();
    void (async () => {
      const response = await fetch("/api/billing/account?plans=1", {
        signal: controller.signal, credentials: "omit",
      });
      if (!response.ok) throw new Error("Planos indisponíveis.");
      const result = await response.json() as { plans: PlanOption[];personalized?:boolean;trialAvailable?:boolean };
      setCommercial(result.personalized===true);setTrial(result.trialAvailable===true);
      setPlans(result.plans);
    })().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  return <main className="public-plans">
    <header className="public-plans-header">
      <BrandLink href={`https://${domain}/`} />
      <a href={`${app}?area=acesso`}>Já tenho conta</a>
    </header>
    <div className="public-plans-content">
      <h1>Escolha seu plano</h1>
      <p>Crie sua conta, configure sua vitrine e conclua a assinatura no painel.</p>
      {trial&&<p>30 dias grátis para novos clientes, sem pagamento inicial.</p>}
      {personalizedPreviewEnabled||commercial ? <PlanBuilderCard continueHref={`${app}?area=acesso&modo=cadastro`}/> : failed ? <p role="alert">Não foi possível carregar os planos. Atualize a página para tentar novamente.</p>
        : !plans ? <p role="status">Carregando planos…</p>
        : <div className="my-plan-grid">
          {plans.map(plan => <article className="my-plan-option" key={plan.id}>
            <h2>{plan.title}</h2>
            <p>{plan.detail}</p>
            <ul>{plan.features.map(feature => <li key={feature}><Check size={16} aria-hidden="true" />{feature}</li>)}</ul>
            {plan.available
              ? <><p><strong>{formatBillingMoney(plan.monthlyCents)}</strong> / mês</p>
                <a className="access-submit" href={`${app}?area=acesso&modo=cadastro&plano=${plan.id}`}>Contratar {plan.title} <ArrowRight size={16} aria-hidden="true" /></a></>
              : <p>Contratação indisponível no momento</p>}
          </article>)}
        </div>}
    </div>
  </main>;
}
