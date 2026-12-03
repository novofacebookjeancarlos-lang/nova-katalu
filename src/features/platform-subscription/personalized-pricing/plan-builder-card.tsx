import { useEffect, useId, useState } from "react";
import { ArrowRight, Check, Film, ShoppingBag, Store } from "lucide-react";
import { calculatePlan, type PlanSelection } from "./calculate-plan";
import { pricingConfig } from "./pricing.config";
import { defaultSelection, nextSelection, previewHref } from "./selection";
import { readPreview, savePreview } from "./preview-state";
import { formatBillingMoney as money } from "../plan-account";
import "./plan-builder.css";

type Tier = { readonly limit: number; readonly cents: number };
const number = (value: number) => value.toLocaleString("pt-BR");

function TierChoices({ title, tiers, selected, onSelect, prefix }: {
  title: string; tiers: readonly Tier[]; selected: number; onSelect: (limit: number) => void; prefix: string;
}) {
  const group = useId();
  return <fieldset className="pb-group">
    <legend>{title}</legend>
    <div className="pb-tiers">{tiers.map((tier, index) => <label key={tier.limit} className="pb-option">
      <input type="radio" name={group} checked={selected === tier.limit} onChange={() => onSelect(tier.limit)} />
      <span>{prefix ? prefix + " " + number(tier.limit) : index === 0 ? "Até " + number(tier.limit) : number(tiers[index - 1].limit + 1) + "–" + number(tier.limit)}</span>
      <small>{tier.cents ? "+" + money(tier.cents) : "Incluso"}</small>
    </label>)}</div>
  </fieldset>;
}

export function PlanBuilderCard({ mode = "signup", initialSelection = defaultSelection, continueHref, restore = true, fixedType, allowVideo = true, onConfirm, busy = false }: {
  mode?: "signup" | "upgrade"; initialSelection?: PlanSelection; continueHref?: string; restore?: boolean;
  fixedType?: PlanSelection["tipo"]; allowVideo?: boolean; onConfirm?: (selection:PlanSelection)=>void; busy?:boolean;
}) {
  const id = useId();
  const [selection, setSelection] = useState(initialSelection);
  const [saved, setSaved] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const draft = restore ? readPreview() : undefined;
    if (draft) setSelection({...draft,...(fixedType?{tipo:fixedType}:{}),...(!allowVideo?{videoHospedagem:undefined,videoViews:undefined}:{})});
    setReady(true);
  }, [restore,fixedType,allowVideo]);
  const quote = calculatePlan(selection);
  const config = pricingConfig[selection.tipo];
  const video = selection.videoHospedagem !== undefined;
  function update(patch: Partial<PlanSelection>) {
    setSaved("");
    setSelection(current => ({ ...current, ...patch }));
  }
  function save() {
    setSaved(savePreview(selection) ? "Simulação salva neste navegador." : "Não foi possível salvar no navegador. Sua seleção continua nesta tela.");
  }
  return <section className="pb-card" aria-labelledby={id + "-title"} data-plan-builder data-ready={ready}>
    <div className="pb-head"><span className="pb-eyebrow">{onConfirm ? "Contratação · Sandbox" : "Simulador · Homologação"}</span>
      <h2 id={id + "-title"}>{mode === "upgrade" ? "Simule seu novo plano" : "Monte seu plano"}</h2>
      <p>{onConfirm ? "Confira os limites e valores antes de confirmar o pagamento de teste." : "Escolha o que sua loja precisa. Esta simulação não altera sua assinatura nem gera cobrança."}</p>
    </div>
    <div className="pb-layout" inert={!ready}><div className="pb-fields">
      <fieldset className="pb-group"><legend>1. Como você quer vender?</legend>
        <div className="pb-types">
          <label className="pb-option"><input type="radio" name={id + "-type"} checked={selection.tipo === "catalogo"} disabled={fixedType==="loja"||busy} onChange={() => update({ tipo: "catalogo" })}/>
            <Store aria-hidden="true" size={22}/><span>Catálogo</span><small>Pedidos pelo WhatsApp</small></label>
          <label className="pb-option"><input type="radio" name={id + "-type"} checked={selection.tipo === "loja"} disabled={fixedType==="catalogo"||busy} onChange={() => update({ tipo: "loja" })}/>
            <ShoppingBag aria-hidden="true" size={22}/><span>Loja virtual</span><small>Checkout online</small></label>
        </div>
      </fieldset>
      <TierChoices title="2. Quantidade de produtos" tiers={config.products} selected={selection.faixaProdutos} onSelect={faixaProdutos => update({ faixaProdutos })} prefix="" />
      <TierChoices title="3. Fotos por produto" tiers={config.photos} selected={selection.faixaFotos} onSelect={faixaFotos => update({ faixaFotos })} prefix="" />
      <p className="pb-note">Precisa de mais de 10.000 produtos ou 30 fotos por produto? Fale com a gente.</p>
      {allowVideo&&<div className="pb-video"><label className="pb-video-toggle"><Film size={20} aria-hidden="true"/><span><strong>Adicionar vídeos de até {pricingConfig.video.maxDurationSeconds}s</strong><small>Opcional · hospedagem e visualizações</small></span>
        <input type="checkbox" checked={video} onChange={e => update(e.target.checked ? { videoHospedagem: pricingConfig.video.hosting[0].limit, videoViews: pricingConfig.video.views[0].limit } : { videoHospedagem: undefined, videoViews: undefined })}/></label>
        {video && <div className="pb-video-content">
          <p>A hospedagem define quantos vídeos podem ficar na loja. As visualizações são renovadas a cada ciclo.</p>
          <TierChoices title="Vídeos hospedados" tiers={pricingConfig.video.hosting} selected={selection.videoHospedagem!} onSelect={videoHospedagem => update({ videoHospedagem })} prefix="Até" />
          <TierChoices title="Visualizações por mês" tiers={pricingConfig.video.views} selected={selection.videoViews!} onSelect={videoViews => update({ videoViews })} prefix="Até" />
        </div>}
      </div>}
    </div><aside className="pb-summary" aria-label="Resumo da simulação">
      <h3>Seu plano mensal</h3>
      <div className="pb-total" aria-live="polite" aria-atomic="true" data-plan-total><strong>{money(quote.total)}</strong><span>/ mês</span></div>
      <dl><div><dt>Plano base</dt><dd>{money(quote.base)}</dd></div>
        <div><dt>Produtos adicionais</dt><dd>{money(quote.adicionalProdutos)}</dd></div>
        <div><dt>Fotos adicionais</dt><dd>{money(quote.adicionalFotos)}</dd></div>
        {quote.ajusteArredondamento !== 0 && <div><dt>Ajuste de arredondamento</dt><dd>{money(quote.ajusteArredondamento)}</dd></div>}
        {video && <><div><dt>Hospedagem de vídeos</dt><dd>{money(quote.videoHospedagem)}</dd></div><div><dt>Visualizações mensais</dt><dd>{money(quote.videoViews)}</dd></div></>}
      </dl>
      <ul className="pb-included"><li><Check size={16} aria-hidden="true"/> {number(quote.limites.maxProdutos)} produtos</li><li><Check size={16} aria-hidden="true"/> {number(quote.limites.maxFotosPorProduto)} fotos por produto</li>
        {video && <><li><Check size={16} aria-hidden="true"/> {number(quote.limites.maxVideos)} vídeos</li><li><Check size={16} aria-hidden="true"/> {number(quote.limites.maxViewsMes)} visualizações/mês</li></>}</ul>
      <button className="pb-primary" type="button" disabled={busy} onClick={()=>onConfirm?onConfirm(selection):save()}>{onConfirm?(mode==="upgrade"?"Alterar plano":"Contratar"):"Salvar simulação"}</button>
      {continueHref && <a className="pb-continue" href={previewHref(continueHref, selection)}>Continuar para cadastro <ArrowRight size={16} aria-hidden="true"/></a>}
      <p className="pb-note">{onConfirm?"A seleção só será contratada após confirmar os dados de pagamento.":"Contratação personalizada ainda indisponível. O plano vigente não muda."}</p>
      <p className="pb-status" role="status">{saved}</p>
    </aside></div>
  </section>;
}

/** The enforcement flow can supply the current contracted selection once implemented. */
export function LimitPlanPreview({ current, kind }: { current: PlanSelection; kind: "products" | "photos" }) {
  const next = nextSelection(current, kind);
  if (!next) return <p>Você atingiu o maior plano disponível. Fale com a gente.</p>;
  return <PlanBuilderCard mode="upgrade" initialSelection={next} restore={false}/>;
}
