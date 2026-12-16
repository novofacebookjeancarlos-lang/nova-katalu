import { Card, Field, Select, Input, Choice } from "../../ui";
import type { SalesMode } from "../../lib/catalog";
import type { PurchaseMode, StorefrontSettings } from "../../features/storefront/config/defaults";

const toggles = [
  ["showPrice", "Mostrar preço"],
  ["showSearch", "Mostrar busca"],
  ["showCategories", "Mostrar categorias"],
  ["showSoldOut", "Mostrar produtos esgotados"],
  ["showPromotion", "Mostrar preço anterior em promoções"],
] as const;
const modes: Record<PurchaseMode, string> = {
  both: "Sacola e WhatsApp", whatsapp: "Só WhatsApp", bag: "Só sacola", browse: "Nenhum botão",
};

export function StorefrontSettingsEditor({ mode, settings, onChange }: {
  mode?: SalesMode;
  settings?: StorefrontSettings;
  onChange: (settings: StorefrontSettings) => void;
}) {
  const online = mode === "storefront";
  const update = (values: StorefrontSettings) => onChange({ ...settings, ...values });
  return <Card title="Compra e exibição">
    {online ? <p className="ui-muted">Sacola e checkout. Na loja virtual o preço é obrigatório para o pagamento.</p> :
      <Field label="Modo de compra"><Select value={settings?.purchaseMode ?? "both"}
        onChange={event => update({ purchaseMode: event.target.value as PurchaseMode })}>
        {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Select></Field>}
    {toggles.map(([key, label]) => {
      const locked = online && key === "showPrice";
      return <Choice key={key} label={label} checked={locked || settings?.[key] !== false} disabled={locked} onChange={event=>update({[key]:event.target.checked})}/>;
    })}
    <div className="pt-editor-form-grid">
      <Field label="Barra de aviso (opcional)"><Input value={settings?.announcement ?? ""} maxLength={100}
        onChange={event => update({ announcement: event.target.value })} /></Field>
      {online && <Field label="Máximo de parcelas no cartão">
        <Select value={settings?.installments ?? ""} onChange={event => update({
          installments: event.target.value ? Number(event.target.value) : undefined,
        })}>
          <option value="">Padrão do Mercado Pago</option>
          {Array.from({ length: 24 }, (_, i) => i + 1).map(count => <option key={count} value={count}>{count}x</option>)}
        </Select>
      </Field>}
      <Field label="Texto do botão de compra"><Input value={settings?.addLabel ?? ""} maxLength={40}
        onChange={event => update({ addLabel: event.target.value })} /></Field>
    </div>
  </Card>;
}
