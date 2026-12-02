import { demoStorePath } from "../../lib/store-demos";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check, Image as ImageIcon, Upload } from "lucide-react";
import { layoutNames, layouts, resolveLayout, type SalesMode, type Theme } from "../../lib/catalog";
import { MediaField } from "../media-field";
import "./onboarding-steps.css";

const headings: Record<number, { title: string; copy: string }> = {
  2: { title: "Vamos conhecer seu negócio", copy: "Comece com as informações que seus clientes verão na vitrine." },
  3: { title: "Encontre o estilo da sua marca", copy: "Escolha a tipografia que combina com a personalidade do seu negócio." },
  4: { title: "Dê identidade à sua vitrine", copy: "Adicione sua logo, banner e as cores que representam sua marca." },
  5: { title: "Organize a apresentação", copy: "Escolha como seus produtos serão exibidos. Você pode alterar depois." },
};
const typography = [
  { id: "moderno", title: "Moderna", example: "Sua marca", family: "system-ui, sans-serif", detail: "Clara e direta" },
  { id: "editorial", title: "Editorial", example: "Sua marca", family: "Georgia, serif", detail: "Sofisticada e atemporal" },
  { id: "classico", title: "Clássica", example: "Sua marca", family: "Palatino, Georgia, serif", detail: "Tradicional e acolhedora" },
];
const palettes = ["#3d5145", "#173c98", "#a84932", "#24262e", "#883c62"];

export function OnboardingSteps({ db, storeId, salesMode, onSalesModeChange, theme, step, saving, uploading, update, trackUpload, onNext, onBack }: {
  db: SupabaseClient; storeId: string; salesMode?: SalesMode; onSalesModeChange: (mode: SalesMode) => void;
  theme: Theme; step: number;
  saving: boolean; uploading: number; update: (change: Partial<Theme>) => void;
  trackUpload: (busy: boolean) => void; onNext: () => void; onBack: () => void;
}) {
  const content = headings[step];
  if (!content) return null;
  const canContinue = !saving && uploading === 0 && (step !== 2 || theme.name.trim().length > 0);

  return <section className="card shop-settings onboarding-step" id="configuracao" aria-labelledby="onboarding-step-title">
    <div className="onboarding-step-meta">
      <span className="onboarding-counter">Etapa {step - 1} de 5</span>
      <span>Configuração da vitrine</span>
    </div>
    <progress className="onboarding-progress" max={5} value={step - 1} aria-label="Progresso de configuração" />
    <h2 id="onboarding-step-title">{content.title}</h2>
    <p className="remote-onboarding-copy">{content.copy}</p>
    <p className="onboarding-sales-mode">Modalidade: <strong>{salesMode === "storefront" ? "Loja virtual" : "Catálogo por WhatsApp"}</strong></p>

    {step === 2 && <fieldset className="onboarding-choice-grid">
      <legend>Como deseja vender?</legend>
      <label className="onboarding-choice" data-selected={salesMode !== "storefront"}>
        <input type="radio" name="sales-mode" value="catalog" checked={salesMode !== "storefront"}
          disabled={saving} onChange={() => onSalesModeChange("catalog")} />
        <strong>Catálogo por WhatsApp</strong>
        <small>Contratação em teste: o cliente fecha o pedido pelo WhatsApp</small>
      </label>
      <label className="onboarding-choice" data-selected={salesMode === "storefront"}>
        <input type="radio" name="sales-mode" value="storefront" checked={salesMode === "storefront"}
          disabled={saving} onChange={() => onSalesModeChange("storefront")} />
        <strong>Loja virtual</strong>
        <small>Checkout Mercado Pago e Melhor Envio ainda não homologados; contratação indisponível</small>
      </label>
    </fieldset>}

    {step === 2 && <div className="onboarding-fields">
      <label>Nome da loja <input required autoComplete="organization" maxLength={100} value={theme.name}
        onChange={event => update({ name: event.target.value })} placeholder="Como sua loja se chama?" />
        <small>Será o título principal da sua vitrine.</small>
      </label>
      <label>O que sua loja vende? <input maxLength={120} value={theme.segment ?? ""}
        onChange={event => update({ segment: event.target.value })} placeholder="Ex.: Roupas femininas, acessórios, cosméticos" />
        <small>Ajude os clientes a entender o seu negócio.</small>
      </label>
    </div>}

    {step === 3 && <fieldset className="onboarding-choice-grid onboarding-type-grid">
      <legend>Tipografia dos títulos</legend>
      {typography.map(option => <label key={option.id} className="onboarding-choice" data-selected={theme.font === option.id}>
        <input type="radio" name="onboarding-font" value={option.id} checked={theme.font === option.id}
          onChange={() => update({ font: option.id })} />
        <span className="onboarding-type-preview" style={{ fontFamily: option.family }}>{option.example}</span>
        <strong>{option.title}</strong><small>{option.detail}</small>
        {theme.font === option.id && <Check className="onboarding-choice-check" size={17} aria-hidden="true" />}
      </label>)}
    </fieldset>}

    {step === 4 && <div className="onboarding-identity">
      <fieldset className="onboarding-palette">
        <legend>Cor principal</legend>
        <p>Aplicada aos botões e destaques dos produtos.</p>
        <div>{palettes.map(color => <button key={color} type="button" aria-pressed={theme.accent === color}
          aria-label={`Escolher cor ${color}`} style={{ backgroundColor: color }} onClick={() => update({ accent: color })} />)}
          <label>Outra cor <input type="color" aria-label="Cor personalizada" value={theme.accent ?? palettes[0]}
            onChange={event => update({ accent: event.target.value })} /></label></div>
      </fieldset>
      <div className="onboarding-media-grid">
        {(["logo", "banner"] as const).map(area => <div className="onboarding-media-card" key={area}>
          <strong>{area === "logo" ? "Logo da loja" : "Banner principal"}</strong>
          <div className="onboarding-media-image" data-area={area}>
            {theme[area] ? <img src={theme[area]} alt={area === "logo" ? "Logo selecionada" : "Banner selecionado"} /> :
              <ImageIcon size={26} aria-hidden="true" />}
          </div>
          <MediaField db={db} shop={storeId} area={area === "logo" ? "logo" : "product"} onUploadChange={trackUpload}
            onUploaded={([url]) => update({ [area]: url })}
            label={<><Upload size={15} aria-hidden="true" /> {area === "logo" ? "Escolher logo" : "Escolher banner"}</>} />
          {theme[area] && <button type="button" className="onboarding-media-remove"
            onClick={() => update({ [area]: undefined })}>Remover imagem</button>}
        </div>)}
      </div>
      <label>WhatsApp para receber contatos <input type="tel" autoComplete="tel" inputMode="tel"
        placeholder="5562999999999" value={theme.whatsapp ?? ""}
        onChange={event => update({ whatsapp: event.target.value })} />
        <small>Inclua o código do país e o DDD, se desejar contato por WhatsApp.</small>
      </label>
    </div>}

    {step === 5 && <fieldset className="onboarding-choice-grid onboarding-layout-grid">
      <legend>Layout da vitrine</legend>
      {layouts.map(layout => <div className="onboarding-layout-item" key={layout}><label className="onboarding-choice" data-selected={resolveLayout(theme.layout) === layout}>
        <input type="radio" name="onboarding-layout" value={layout} checked={resolveLayout(theme.layout) === layout}
          onChange={() => update({ layout })} />
        <span className="onboarding-layout-preview" data-layout={layout} aria-hidden="true">
          <i /><i /><i /><i /><i /><i />
        </span>
        <strong>{layoutNames[layout]}</strong>
        {resolveLayout(theme.layout) === layout && <Check className="onboarding-choice-check" size={17} aria-hidden="true" />}
      </label><a href={demoStorePath(layout)} target="_blank" rel="noopener">Ver demo de {layoutNames[layout]}</a></div>)}
    </fieldset>}

    <div className="onboarding-actions">
      {step > 2 ? <button type="button" className="onboarding-back" disabled={saving || uploading > 0} onClick={onBack}>Voltar</button> : <span />}
      <button type="button" disabled={!canContinue} onClick={onNext}>
        {saving ? "Salvando…" : uploading > 0 ? "Enviando imagens…" : "Salvar e continuar"}
      </button>
    </div>
  </section>;
}
