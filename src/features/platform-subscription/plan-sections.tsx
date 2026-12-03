import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import { Check, CalendarDays, QrCode, RefreshCw } from "lucide-react";
import { PlanBuilderCard, personalizedPreviewEnabled, selectionForMode } from "./personalized-pricing";
import {
  canChoosePlan, formatBillingDate, formatBillingMoney, subscriptionLabel,
  type BillingOverview, type PlanId,
} from "./plan-account";

export function CurrentPlan({ overview, busy, onInvoice }: {
  overview: BillingOverview; busy: boolean; onInvoice: () => void;
}) {
  const reduce=useReducedMotion();
  const sub = overview.subscription;
  const access=overview.personalized?.accessState;
  const status = access==="support_locked"?"Bloqueado":access==="grace_panel"||access==="grace_public"?"Em atraso":access==="preparing"?"Ativação pendente":overview.personalized?.trial?.active ? "Em cortesia" : subscriptionLabel(sub);
  const plan = overview.plans.find(p => p.id === overview.store?.mode);
  return <motion.section initial={reduce?false:{opacity:0,y:12}} animate={{opacity:1,y:0}} className="my-plan-current" aria-labelledby="current-plan-title">
    <div className="my-plan-current-top">
      <div>
        <p className="my-plan-eyebrow">Minha assinatura</p>
        <h2 id="current-plan-title">{plan?.title ?? "Escolha seu plano"}{overview.personalized?.terms ? " personalizado" : ""}</h2>
        <p>{plan?.detail ?? "Seu catálogo ainda não foi criado."}</p>
      </div>
      <span className="my-plan-state" data-state={status.toLowerCase()}>{status}</span>
    </div>
    <div className="my-plan-facts">
      <div><span>Valor mensal atual</span><strong>{overview.personalized?.trial?.active ? "R$ 0,00" : sub ? formatBillingMoney(sub.monthlyCents) : "Ainda não contratado"}</strong></div>
      <div><span>Válido até</span><strong>{formatBillingDate(overview.personalized?.trial?.active?overview.personalized.trial.firstDueOn:sub?.paidUntil ?? null)}</strong></div>
      <div><span>Próxima cobrança</span><strong>{formatBillingDate(overview.pendingCharge?.dueOn ?? overview.personalized?.scheduled?.effectiveOn ?? (overview.personalized?.trial?.active?overview.personalized.trial.firstDueOn:null))}</strong></div>
    </div>
    {overview.personalized?.terms&&<div className="my-plan-facts"><div><span>Produtos</span><strong>{overview.personalized.usage?.products??"—"} / {overview.personalized.terms.products}</strong></div><div><span>Fotos por produto</span><strong>{overview.personalized.usage?.photos??"—"} / {overview.personalized.terms.photos}</strong></div><div><span>Mensalidade contratada</span><strong>{formatBillingMoney(overview.personalized.terms.monthlyCents)}</strong></div></div>}
    {access==="support_locked"&&<p className="my-plan-guidance" role="alert">Acesso bloqueado após 7 dias de atraso. Depois do pagamento, fale com o suporte para reativação.</p>}
    {access==="grace_panel"&&<p className="my-plan-guidance" role="alert">Sua vitrine está bloqueada. Regularize antes do bloqueio do painel no 7º dia.</p>}
    {access==="grace_public"&&<p className="my-plan-guidance" role="alert">Mensalidade em atraso. A vitrine será bloqueada no 3º dia e o painel no 7º dia.</p>}
    {overview.personalized?.trial?.active?<p className="my-plan-guidance"><strong>{Math.max(0,Math.ceil((Date.parse(overview.personalized.trial.endsAt)-Date.now())/86400000))} dias grátis restantes.</strong> Primeira mensalidade programada para {formatBillingDate(overview.personalized.trial.firstDueOn)}. Nenhum pagamento hoje.</p>:null}
    {sub?.environmentMismatch ? <p className="my-plan-guidance" role="alert">Esta assinatura pertence a um ambiente financeiro anterior. Consulte o suporte antes de renovar.</p> : sub?.hasProvider && sub.status !== "canceled" ? <div className="my-plan-renewal">
      <span className="my-plan-mini-icon"><RefreshCw size={19} aria-hidden="true" /></span>
      <div>
        <strong>Mensalidade recorrente</strong>
        <p>O Asaas gera as cobranças do plano mensalmente. Pagamentos por Pix precisam ser realizados a cada cobrança.</p>
      </div>
      <RippleButton type="button" className="my-plan-secondary" onClick={onInvoice} disabled={busy}>
        <QrCode size={17} aria-hidden="true" /> {busy ? "Consultando…" : "Ver mensalidade"}
      </RippleButton>
    </div> : sub?.paidUntil ? <p className="my-plan-guidance" role="note">
      Este plano tem vigência registrada, mas não possui assinatura recorrente vinculada ao Asaas.
      Para configurar a renovação, solicite atendimento antes do vencimento.
    </p> : <p className="my-plan-guidance" role="note">
      Sua assinatura será ativada quando o pagamento for confirmado pelo servidor.
    </p>}
  </motion.section>;
}

export function AvailablePlans({ overview, changing, onChoose }: {
  overview: BillingOverview; changing: boolean; onChoose: (id: PlanId) => void;
}) {
  const reduce=useReducedMotion();
  const selectable = canChoosePlan(overview);
  return <section className="my-plan-options" aria-labelledby="available-plans-title">
    <div className="my-plan-section-heading">
      <div><h2 id="available-plans-title">Planos para sua loja</h2>
        <p>Compare os recursos e escolha o que faz sentido para o seu negócio.</p></div>
    </div>
    {personalizedPreviewEnabled && <PlanBuilderCard mode={overview.subscription?.status==="active" && !!overview.store ? "upgrade" : "signup"} restore={false} initialSelection={selectionForMode(overview.store?.mode === "storefront" ? "loja" : "catalogo")}/>}
    {personalizedPreviewEnabled && <h3>Opções de contratação vigentes</h3>}
    <div className="my-plan-grid">
      {overview.plans.map(plan => {
        const current = overview.store?.mode === plan.id;
        const upgrade = plan.id === "storefront" && overview.store?.mode === "catalog";
        return <motion.article initial={reduce?false:{opacity:0,y:10}} animate={{opacity:1,y:0}} whileHover={reduce?undefined:{y:-3}} key={plan.id} className="my-plan-option" data-current={current} aria-label={plan.title}>
          <div className="my-plan-option-top">
            <div>
              <h3>{plan.title}</h3><p>{plan.detail}</p>
            </div>
            {current ? <span className="my-plan-chip">Selecionado</span> :
              !plan.available ? <span className="my-plan-chip my-plan-chip-muted">{upgrade ? "Upgrade em breve" : "Em breve"}</span> :
              upgrade ? <span className="my-plan-chip">Upgrade</span> : null}
          </div>
          <div className="my-plan-option-price">
            <strong>{plan.available ? formatBillingMoney(plan.monthlyCents) : "Em preparação"}</strong>
            {plan.available && <span>/ mês</span>}
          </div>
          <ul className="my-plan-features">
            {plan.features.map(feature => <li key={feature}><Check size={16} aria-hidden="true" />{feature}</li>)}
          </ul>
          {current ? <span className="my-plan-option-action" aria-current="true">Seu plano selecionado</span> :
            !plan.available ? <p className="my-plan-option-hint">A contratação será habilitada após homologação dos pagamentos e entregas.</p> :
            !overview.store ? <p className="my-plan-option-hint">Crie seu catálogo para contratar este plano.</p> :
            selectable ? <RippleButton className="my-plan-option-action my-plan-option-select" type="button"
              onClick={() => onChoose(plan.id)} disabled={changing}>
              {changing ? "Atualizando…" : "Escolher este plano"}
            </RippleButton> :
            <p className="my-plan-option-hint">Alteração de plano após a contratação requer conciliação financeira e suporte.</p>}
        </motion.article>;
      })}
    </div>
  </section>;
}

const chargeNames: Record<string, string> = {
  paid: "Paga", pending: "Em aberto", late: "Atrasada", reversed: "Estornada", canceled: "Cancelada",
};
export function BillingHistory({ overview }: { overview: BillingOverview }) {
  return <section className="my-plan-history" aria-labelledby="billing-history-title">
    <div className="my-plan-section-heading">
      <div><h2 id="billing-history-title">Histórico de mensalidades</h2>
        <p>Cobranças registradas para esta loja, com confirmação pelo servidor.</p></div>
      <CalendarDays size={20} aria-hidden="true" />
    </div>
    {!overview.charges.length ? <p className="my-plan-empty">Nenhuma mensalidade registrada até o momento.</p> :
      <div className="my-plan-table-scroll">
        <table className="my-plan-table"><thead><tr>
          <th scope="col">Vencimento</th><th scope="col">Valor</th><th scope="col">Situação</th>
        </tr></thead><tbody>
          {overview.charges.map((charge, index) => <tr key={`${charge.dueOn}-${index}`}>
            <td>{formatBillingDate(charge.dueOn)}</td>
            <td>{formatBillingMoney(charge.amountCents)}</td>
            <td><span className="my-plan-charge-status" data-status={charge.status}>{chargeNames[charge.status] ?? charge.status}</span></td>
          </tr>)}
        </tbody></table>
      </div>}
  </section>;
}
