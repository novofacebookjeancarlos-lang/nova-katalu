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
  const [message, setMessage] = useState("");

  function generate() {
    const combinations = (values(sizes).length ? values(sizes) : [""]).flatMap(size =>
      (values(colors).length ? values(colors) : [""]).map(color => ({
        label: [size, color].filter(Boolean).join(" / "),
        attributes: { ...(size && { Tamanho: size }), ...(color && { Cor: color }) },
      })),
    ).filter(option => option.label);
    if (!combinations.length || combinations.length + options.length > 30) {
      setMessage("Informe tamanhos ou cores e mantenha até 30 variações.");
      return;
    }
    onChange(current => [...current, ...combinations
      .filter(option => !current.some(existing => existing.label === option.label))
      .map(option => ({ ...option, id: crypto.randomUUID(), stock: 0, price_cents: null }))]);
    setMessage("");
  }

  function update(id: string, patch: Partial<Variant>) {
    onChange(current => current.map(option => option.id === id ? { ...option, ...patch } : option));
  }

  return <fieldset>
    <legend>Variações e estoque</legend>
    <label>Tamanhos separados por vírgula <input value={sizes} onChange={event => setSizes(event.target.value)} placeholder="P, M, G" /></label>
    <label>Cores separadas por vírgula <input value={colors} onChange={event => setColors(event.target.value)} placeholder="Preto, Branco" /></label>
    <button type="button" onClick={generate}>Gerar combinações</button>
    <p role="status">{message}</p>
    {!options.length && <label>Estoque do produto <input name="stock" type="number" min="0" required defaultValue={0} /></label>}
    {options.map(option => <fieldset key={option.id}>
      <legend>{option.label}</legend>
      <label>Nome <input required maxLength={120} value={option.label} onChange={event => update(option.id, { label: event.target.value })} /></label>
      <label>Código da variação (SKU) <input maxLength={120} value={option.sku ?? ""} onChange={event => update(option.id, { sku: event.target.value })} /></label>
      <label>Estoque <input required type="number" min="0" value={option.stock} onChange={event => update(option.id, { stock: event.target.valueAsNumber || 0 })} /></label>
      <label>Preço em centavos <input type="number" min="0" value={option.price_cents ?? ""} onChange={event => update(option.id, { price_cents: event.target.value === "" ? null : event.target.valueAsNumber })} /></label>
      {option.photo && <><img src={option.photo} width={72} height={72} alt={option.label} /><button type="button" onClick={() => update(option.id, { photo: null })}>Remover foto</button></>}
      <MediaField db={db} shop={shop} area="product" onUploadChange={onUploadChange} onUploaded={([photo]) => update(option.id, { photo })} />
      <button type="button" onClick={() => onChange(current => current.filter(item => item.id !== option.id))}>Remover variação</button>
    </fieldset>)}
  </fieldset>;
}
