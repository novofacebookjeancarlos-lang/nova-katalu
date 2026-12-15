import type { ReactNode } from "react";
import { ArrowRight, Check, ChevronLeft, LockKeyhole, MessageCircle, Package, ShieldCheck, ShoppingBag } from "lucide-react";
import { BrandLink } from "../../components/brand-link";
import { ActionButton, InlineStatus } from "../../ui/vitrina/primitives";
import { money, shortDate, type CommercialOffer, type CommercialQuote } from "./contracts";
import type { CheckoutStage } from "./checkout-stage";
import "./initial-checkout.css";

type Props = {
  stage: Exclude<CheckoutStage, "account">;
  offers: CommercialOffer[];
  selected: string;
  quote: CommercialQuote | null;
  loading: boolean;
  busy: boolean;
  error: string;
  onSelect: (id: string) => void;
  onQuote: () => void;
  onConfirm: () => void;
  onBack: () => void;
  onReload: () => void;
  payment: ReactNode;
  trialChoice?: boolean;
  trialFlow?: boolean;
  trialReady?: boolean;
  trialForm?: ReactNode;
};

const steps = ["Plano", "Revisão", "Pagamento"];
const stageIndex = { choose: 0, review: 1, payment: 2 };
const headings = {
  choose: ["Escolha como quer vender.", "Comece com o plano certo para seu negócio. Você configura sua vitrine depois."],
  review: ["Confira seu pedido.", "Revise o plano e os valores antes de continuar para o pagamento."],
  payment: ["Finalize sua contratação.", "Informe seus dados de cobrança e pague com Pix para ativar sua assinatura."],
};

function PlanOption({ offer, selected, busy, onSelect, trialFlow }: { offer: CommercialOffer; selected: boolean; busy: boolean; onSelect: (id: string) => void; trialFlow: boolean }) {
  const available = offer.state === "available" && !!offer.offerId && offer.monthlyUnitCents !== null;
  const store = offer.mode === "storefront";
  const Icon = store ? ShoppingBag : MessageCircle;
  return <label className="first-checkout-option" data-selected={selected} data-available={available}>
    <div className="first-checkout-option-top">
      <span className="first-checkout-icon"><Icon size={22} aria-hidden="true"/></span>
      <input type="radio" name="checkout-plan" value={offer.offerId ?? offer.code} checked={selected} disabled={!available || busy}
        onChange={() => { if (offer.offerId) onSelect(offer.offerId); }} aria-label={offer.name}/>
    </div>
    <strong className="first-checkout-plan-name">{offer.name}</strong>
    <p>{store ? "Venda pela internet com checkout online." : "Apresente seus produtos e receba pedidos pelo WhatsApp."}</p>
    <ul>
      <li><Check size={16} aria-hidden="true"/>{offer.products} produtos</li>
      <li><Check size={16} aria-hidden="true"/>{offer.photosPerProduct} fotos por produto</li>
      <li><Check size={16} aria-hidden="true"/>Vitrine com visual personalizável</li>
      <li><Check size={16} aria-hidden="true"/>Domínio próprio incluso na assinatura</li>
    </ul>
    <span className="first-checkout-plan-price">{available ? <>{trialFlow ? <><strong>7 dias grátis</strong><small>Depois, {money(offer.monthlyUnitCents!)}/mês</small></> : <>{money(offer.monthlyUnitCents!)} <small>/ mês</small></>}</> : "Indisponível"}</span>
  </label>;
}

function OrderSummary({ stage, offer, quote, busy, loading, onQuote, onConfirm, trialFlow, trialReady }: Pick<Props, "stage" | "quote" | "busy" | "loading" | "onQuote" | "onConfirm" | "trialFlow" | "trialReady"> & { offer?: CommercialOffer }) {
  const monthly = quote?.monthlyTotalCents ?? offer?.monthlyUnitCents;
  const available = offer?.state === "available" && !!offer.offerId && monthly != null;
  return <aside className="first-checkout-summary" aria-label="Resumo da contratação">
    <div className="first-checkout-summary-title"><Package size={20} aria-hidden="true"/><h2>{trialFlow ? "Seu teste grátis" : "Seu pedido"}</h2></div>
    <div className="first-checkout-summary-plan"><strong>{offer?.name ?? (quote ? (quote.mode === "storefront" ? "Loja virtual" : "Catálogo") : stage === "payment" ? "Assinatura Katáluu" : "Selecione um plano")}</strong>
      {offer && <span>{offer.products} produtos · {offer.photosPerProduct} fotos por produto</span>}
    </div>
    <dl className="first-checkout-totals">
      <div><dt>{trialFlow ? "Mensalidade após 7 dias" : "Mensalidade"}</dt><dd>{monthly == null ? "—" : money(monthly)}</dd></div>
      {quote && !trialFlow && <div><dt>Proposta válida até</dt><dd>{shortDate(quote.expiresOn)}</dd></div>}
    </dl>
    <div className="first-checkout-total"><span>{trialFlow ? "Pagamento hoje" : quote ? "Pagamento agora" : "Total mensal"}</span><strong>{trialFlow ? money(0) : quote ? money(quote.terms.chargeCents) : monthly == null ? "—" : money(monthly)}</strong></div>
    {stage === "choose" && <ActionButton type="button" busy={busy} feedback={{busyLabel:"Consultando…"}} disabled={!available || loading} onClick={onQuote}>{trialFlow ? "Continuar para teste grátis" : "Continuar"} <ArrowRight size={18} aria-hidden="true"/></ActionButton>}
    {stage === "review" && <ActionButton type="button" busy={busy} feedback={{busyLabel:trialFlow?"Ativando…":"Preparando pagamento…"}} disabled={loading || !quote || (trialFlow && !trialReady)} onClick={onConfirm}>{trialFlow ? "Ativar meu teste de 7 dias" : "Continuar para pagamento"} <ArrowRight size={18} aria-hidden="true"/></ActionButton>}
    <p className="first-checkout-secure"><ShieldCheck size={17} aria-hidden="true"/> {trialFlow ? "7 dias grátis. Sem cartão ou Pix agora. A primeira cobrança será gerada no fim do teste." : "Pagamento processado pelo Asaas. Ativação após confirmação."}</p>
    <p className="first-checkout-legal">{trialFlow ? "Ao iniciar, você aceita os" : "Ao contratar, você aceita os"} <a href="https://kataluu.com.br/termos" target="_blank" rel="noreferrer">Termos de uso</a> e a <a href="https://kataluu.com.br/privacidade" target="_blank" rel="noreferrer">Política de privacidade</a>.</p>
  </aside>;
}

export function InitialCheckout({ stage, offers, selected, quote, loading, busy, error, onSelect, onQuote, onConfirm, onBack, onReload, payment, trialChoice = false, trialFlow = false, trialReady = false, trialForm }: Props) {
  const active = stageIndex[stage];
  const offer = offers.find(item => item.offerId === (quote?.items[0]?.offerId ?? selected));
  return <div className="first-checkout">
    <header className="first-checkout-header"><div className="first-checkout-header-inner">
      <BrandLink href="https://kataluu.com.br/"/>
      <span className="first-checkout-security"><LockKeyhole size={16} aria-hidden="true"/> Contratação segura</span>
    </div></header>
    <main className="first-checkout-main">
      <ol className="first-checkout-steps" aria-label="Etapas da contratação">
        {(trialFlow || trialChoice ? ["Plano", "Dados do teste", "Ativação"] : steps).map((step, index) => <li key={step} data-completed={index < active} aria-current={index === active ? "step" : undefined}>
          <span>{index < active ? <Check size={16} aria-hidden="true"/> : index + 1}</span>{step}
        </li>)}
      </ol>
      <div className="first-checkout-heading"><h1>{trialChoice ? "Ative seu teste grátis" : trialFlow && stage === "review" ? "Comece seus 7 dias grátis" : headings[stage][0]}</h1><p>{trialChoice || trialFlow && stage === "review" ? "Confirme seus dados para começar sem pagar nada hoje." : trialFlow && stage === "choose" ? "Escolha seu plano e experimente por 7 dias. Sem cartão e sem pagamento antecipado." : headings[stage][1]}</p></div>
      {error && <InlineStatus tone="danger"><span>{error}</span> <ActionButton variant="secondary" type="button" onClick={onReload} disabled={busy}>Tentar novamente</ActionButton></InlineStatus>}
      {loading && <p className="first-checkout-loading" role="status">Consultando sua contratação…</p>}
      <div className="first-checkout-grid" data-stage={stage} data-summary={!trialChoice && (stage !== "payment" || !!quote)}>
        <div className="first-checkout-content">
          {stage === "choose" && !loading && !error && <fieldset className="first-checkout-fieldset"><legend>Selecione seu plano</legend>
            <div className="first-checkout-options">{offers.map(item => <PlanOption key={item.code} offer={item} selected={!!item.offerId && selected === item.offerId} busy={busy} onSelect={onSelect} trialFlow={trialFlow}/>)}</div>
            {!offers.length && <InlineStatus tone="warning">Não há planos disponíveis no momento. Consulte novamente mais tarde.</InlineStatus>}
          </fieldset>}
          {stage === "review" && quote && <section className="first-checkout-review">
            <h2>{offer?.name ?? (quote.mode === "storefront" ? "Loja virtual" : "Catálogo")}</h2>
            <p>{trialFlow ? "7 dias de acesso gratuito" : "Assinatura mensal Katáluu"}</p>
            {offer && <ul><li><Check size={17} aria-hidden="true"/>{offer.products} produtos</li><li><Check size={17} aria-hidden="true"/>{offer.photosPerProduct} fotos por produto</li></ul>}
            <p>{trialFlow ? "Você começa gratuitamente. No fim do teste, emitiremos o Pix da mensalidade indicada, a menos que cancele antes. Não há débito automático." : "Os valores apresentados foram confirmados pelo servidor. O pagamento será realizado na próxima etapa."}</p>
            {trialFlow && trialForm}
            <ActionButton type="button" variant="secondary" disabled={busy} onClick={onBack}><ChevronLeft size={17} aria-hidden="true"/> Alterar plano</ActionButton>
          </section>}
          {stage === "payment" && <>{!trialChoice&&<InlineStatus tone="info">Pedido recebido. Sua assinatura ainda não está ativa. Conclua o pagamento para liberar o acesso.</InlineStatus>}{payment}</>}
        </div>
        {(stage !== "payment" || quote) && !trialChoice && !loading && !error && <OrderSummary stage={stage} offer={offer} quote={quote} busy={busy} loading={loading} onQuote={onQuote} onConfirm={onConfirm} trialFlow={trialFlow} trialReady={trialReady}/>}
      </div>
    </main>
    <footer className="first-checkout-footer"><span>Katáluu · Plataforma de vendas online</span><span><LockKeyhole size={14} aria-hidden="true"/> Ambiente protegido</span></footer>
  </div>;
}
