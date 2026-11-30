import { useState, type Dispatch, type SetStateAction } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Variant } from "../lib/catalog";
import { MediaField } from "./media-field";

type Props = {
  db: SupabaseClient;
  shop: string;
  options: Variant[];
  onUploadChange?: (busy: boolean) => void;
  onChange: Dispatch<SetStateAction<Variant[]>>;
};

const values = (input: string) => [...new Set(input.split(",").map(value => value.trim()).filter(Boolean))];

export function VariantEditor({ db, shop, options, onChange, onUploadChange }: Props) {
  const [sizes, setSizes] = useState("");
  const [colors, setColors] = useState("");
  const [attributeName, setAttributeName] = useState("");
  const [attributeValues, setAttributeValues] = useState("");
  const [message, setMessage] = useState("");

  function generate() {
    const axes = [
      ["Tamanho", values(sizes)],
      ["Cor", values(colors)],
      [attributeName.trim(), values(attributeValues)],
    ] as const;
    if (!!attributeName.trim() !== !!attributeValues.trim() ||
        /^(cor|tamanho)$/i.test(attributeName.trim())) {
      setMessage("Dê um nome diferente de Cor e Tamanho e informe os valores do atributo.");
      return;
    }
    const active = axes.filter(([name, choices]) => name && choices.length);
    if (!active.length || active.reduce((total, [, choices]) => total * choices.length, 1) > 30) {
      setMessage("Informe os atributos e mantenha até 30 combinações.");
      return;
    }
    const combinations = active.reduce<Record<string, string>[]>((rows, [name, choices]) =>
      rows.flatMap(row => choices.map(choice => ({ ...row, [name]: choice }))), [{}])
      .map(attributes => ({ attributes, label: Object.values(attributes).join(" / ") }));
    const additions = combinations.filter(option => !options.some(existing => existing.label === option.label));
    if (additions.some(option => option.label.length > 120) || additions.length + options.length > 30) {
      setMessage("Mantenha até 30 variações e nomes de até 120 caracteres.");
      return;
    }
    onChange(current => [...current, ...additions
      .map(option => ({ ...option, id: crypto.randomUUID(), stock: 0, price_cents: null }))]);
    setMessage("");
  }

  function update(id: string, patch: Partial<Variant>) {
    onChange(current => current.map(option => option.id === id ? { ...option, ...patch } : option));
  }

  return <div className="variant-editor">
    <div className="form-grid">
    <label>Tamanhos separados por vírgula <input value={sizes} onChange={event => setSizes(event.target.value)} placeholder="P, M, G" /></label>
    <label>Cores separadas por vírgula <input value={colors} onChange={event => setColors(event.target.value)} placeholder="Preto, Branco" /></label>
    <label>Nome do atributo extra <input maxLength={40} value={attributeName} onChange={event => setAttributeName(event.target.value)} placeholder="Material" /></label>
    <label>Valores do atributo extra <input value={attributeValues} onChange={event => setAttributeValues(event.target.value)} placeholder="Algodão, Linho" /></label>
    </div>
    <button type="button" onClick={generate}>Gerar combinações</button>
    <p role="status">{message}</p>
    {!options.length && <label>Estoque do produto <input name="stock" type="number" min="0" required defaultValue={0} /></label>}
    {options.map(option => <fieldset key={option.id}>
      <legend>{option.label}</legend>
      <div className="form-grid">
      <label>Nome <input required maxLength={120} value={option.label} onChange={event => update(option.id, { label: event.target.value })} /></label>
      <label>Código da variação (SKU) <input maxLength={120} value={option.sku ?? ""} onChange={event => update(option.id, { sku: event.target.value })} /></label>
      <label>Estoque <input required type="number" min="0" value={option.stock} onChange={event => update(option.id, { stock: event.target.valueAsNumber || 0 })} /></label>
      <label>Preço em centavos <input type="number" min="0" value={option.price_cents ?? ""} onChange={event => update(option.id, { price_cents: event.target.value === "" ? null : event.target.valueAsNumber })} /></label>
      </div>
      {option.photo && <><img src={option.photo} width={72} height={72} alt={option.label} /><button type="button" onClick={() => update(option.id, { photo: null })}>Remover foto</button></>}
      <MediaField db={db} shop={shop} area="product" onUploadChange={onUploadChange} onUploaded={([photo]) => update(option.id, { photo })} />
      <button type="button" onClick={() => onChange(current => current.filter(item => item.id !== option.id))}>Remover variação</button>
    </fieldset>)}
  </div>;
}
