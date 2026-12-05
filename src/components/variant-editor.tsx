import { countDistinctPhotos } from "../features/platform-subscription/merchant-limits";
import { ProductThumbnail } from "../ui/vitrina/product-thumbnail";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { motion,useReducedMotion } from "motion/react";
import { Search,Check,Plus,Palette,Ruler,SlidersHorizontal } from "lucide-react";
import { WorkspaceDrawer } from "../ui/vitrina/workspace-drawer";
import { RippleButton } from "../ui/vitrina/motion/ripple-button";
import "./variant-picker.css";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Variant } from "../lib/catalog";
import { colorSwatch, retailColors } from "../lib/variant-colors";
import { MediaField } from "./media-field";

type Props = {
  db: SupabaseClient;
  shop: string;
  options: Variant[];
  cover?: string;
  basePhotos?: string[];
  photoLimit?: number;
  onUploadChange?: (busy: boolean) => void;
  onChange: Dispatch<SetStateAction<Variant[]>>;
  stockEditable?: boolean;
};

const values = (input: string) => [...new Set(input.split(",").map(value => value.trim()).filter(Boolean))];

const presets = {
  Tamanho: ["PP", "P", "M", "G", "GG", "XG", "G1", "G2", "G3", "G4", "G5", ...Array.from({ length: 21 }, (_, i) => String(i + 30))],
  Cor: Object.keys(retailColors),
};
type Axis = keyof typeof presets | "custom";

function ColorDot({ value }: { value: string }) {
  const color = colorSwatch(value);
  return color ? <span className="variant-color-dot" aria-hidden="true" style={{ backgroundColor: color }} /> : null;
}

export function VariantEditor({ db, shop, options, onChange, onUploadChange, cover, basePhotos=[], photoLimit=100, stockEditable=true }: Props) {
  const reduce=useReducedMotion();
  const [pickerOpen,setPickerOpen]=useState(false);
  const [query,setQuery]=useState("");
  const [axis, setAxis] = useState<Axis>("Tamanho");
  const [draft, setDraft] = useState<string[]>([]);
  const [extra, setExtra] = useState("");
  const [draftName, setDraftName] = useState("");
  const [sizes, setSizes] = useState(() => [...new Set(options.flatMap(item => item.attributes?.Tamanho ? [item.attributes.Tamanho] : []))]);
  const [colors, setColors] = useState(() => [...new Set(options.flatMap(item => item.attributes?.Cor ? [item.attributes.Cor] : []))]);
  const [attributeName, setAttributeName] = useState("");
  const [attributeValues, setAttributeValues] = useState("");
  const [message, setMessage] = useState("");
  const [batchStock, setBatchStock] = useState("");
  const zeroKey="katalu:variant-explicit-zeros:"+shop;
  const [explicitZeros,setExplicitZeros]=useState<Set<string>>(()=>{
    try{
      const value:unknown=JSON.parse(sessionStorage.getItem(zeroKey)??"null");
      return new Set(Array.isArray(value)?value.filter((id):id is string=>typeof id==="string").slice(-200):[]);
    }catch{return new Set<string>();}
  });
  useEffect(()=>{
    try{sessionStorage.setItem(zeroKey,JSON.stringify([...explicitZeros].slice(-200)));}catch{/* Draft storage is optional. */}
  },[zeroKey,explicitZeros]);
  const batchQuantity = Number(batchStock);
  const canApplyStock = batchStock !== "" && Number.isInteger(batchQuantity) && batchQuantity >= 0 && batchQuantity <= 2147483647;

  function openPicker(next: Axis) {
    setAxis(next);
    setDraft(next === "Tamanho" ? sizes : next === "Cor" ? colors : values(attributeValues));
    setDraftName(attributeName);
    setExtra("");
    setQuery("");
    setPickerOpen(true);
  }
  function confirmPicker() {
    if (axis === "Tamanho") setSizes(draft);
    else if (axis === "Cor") setColors(draft);
    else { setAttributeName(draftName.trim()); setAttributeValues(draft.join(", ")); }
    setPickerOpen(false);
  }
  function addValue() {
    const value = extra.trim();
    if (value) setDraft(current => [...new Set([...current, value])]);
    setExtra("");
  }

  function generate() {
    const axes = [
      ["Tamanho", sizes],
      ["Cor", colors],
      [attributeName.trim(), values(attributeValues)],
    ] as const;
    if (!!attributeName.trim() !== !!attributeValues.trim() ||
        /^(cor|tamanho)$/i.test(attributeName.trim())) {
      setMessage("Dê um nome diferente de Cor e Tamanho e informe os valores do atributo.");
      return;
    }
    const active = axes.filter(([name, choices]) => name && choices.length);
    if (!active.length || active.reduce((total, [, choices]) => total * choices.length, 1) > 200) {
      setMessage("Informe os atributos e mantenha até 200 combinações.");
      return;
    }
    const combinations = active.reduce<Record<string, string>[]>((rows, [name, choices]) =>
      rows.flatMap(row => choices.map(choice => ({ ...row, [name]: choice }))), [{}])
      .map(attributes => ({ attributes, label: Object.values(attributes).join(" / ") }));
    const additions = combinations.filter(option => !options.some(existing => existing.label === option.label));
    if (additions.some(option => option.label.length > 120) || additions.length + options.length > 200) {
      setMessage("Mantenha até 200 variações e nomes de até 120 caracteres.");
      return;
    }
    onChange(current => [...current, ...additions
      .map(option => ({ ...option, id: crypto.randomUUID(), stock: 0, price_cents: null }))]);
    setMessage("");
  }

  function update(id: string, patch: Partial<Variant>) {
    onChange(current => current.map(option => option.id === id ? { ...option, ...patch } : option));
  }

  function applyStockToAll() {
    if (!stockEditable || !canApplyStock) return;
    onChange(current => current.map(option => ({ ...option, stock: batchQuantity })));
    if(batchQuantity===0)setExplicitZeros(current=>new Set([...current,...options.map(option=>option.id)]));
    setMessage(`Estoque aplicado a ${options.length} variações.`);
  }

  return <div className="variant-editor">
    <p>Escolha as opções que você vende e gere uma combinação para cada conjunto.</p>
    <div className="variant-picker-actions">
      <RippleButton type="button" onClick={() => openPicker("Tamanho")}><Ruler size={17} aria-hidden="true"/> Adicionar Tamanho</RippleButton>
      <RippleButton type="button" onClick={() => openPicker("Cor")}><Palette size={17} aria-hidden="true"/> Adicionar Cor</RippleButton>
      <RippleButton type="button" onClick={() => openPicker("custom")}><SlidersHorizontal size={17} aria-hidden="true"/> Outra variação</RippleButton>
    </div>
    {([["Tamanho", sizes, setSizes], ["Cor", colors, setColors]] as const).map(([label, options, setOptions]) => options.length > 0 &&
      <div key={label} className="variant-axis"><strong>{label} ({options.length})</strong><div className="row">
        {options.map(value => <button key={value} className="kat-outline" type="button" aria-label={`Remover ${value} de ${label}`}
          onClick={() => setOptions(current => current.filter(item => item !== value))}>{label === "Cor" && <ColorDot value={value} />}{value} ×</button>)}
      </div></div>)}
    {attributeName && <p><strong>{attributeName}</strong> {attributeValues}</p>}
    <button type="button" disabled={!sizes.length && !colors.length && !attributeValues} onClick={generate}>Gerar combinações</button>
    {pickerOpen&&<WorkspaceDrawer title={axis==="Tamanho"?"Escolher tamanhos":axis==="Cor"?"Escolher cores":"Outra variação"} description="Selecione os valores que o cliente poderá escolher." busy={false} onClose={()=>setPickerOpen(false)}>
      <div className="variant-picker-content">
      {axis==="custom"&&<label>Nome da opção<input maxLength={40} value={draftName} onChange={event=>setDraftName(event.target.value)} placeholder="Material, sabor ou voltagem"/></label>}
      <div className="variant-picker-summary"><strong>{draft.length} selecionado{draft.length===1?"":"s"}</strong>{draft.length>0&&<button type="button" className="vt-secondary" onClick={()=>setDraft([])}>Limpar seleção</button>}</div>
      {axis!=="custom"&&<label className="variant-picker-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label={axis==="Cor"?"Buscar cor":"Buscar tamanho"} value={query} onChange={e=>setQuery(e.target.value)} placeholder={axis==="Cor"?"Buscar cor":"Buscar tamanho"}/></label>}
      <div className="variant-picker-grid" data-axis={axis}>
        {[...new Set([...(axis==="custom"?[]:presets[axis]),...draft])].filter(value=>value.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"))).map(value=>
          <motion.button type="button" key={value} className="variant-picker-value" aria-pressed={draft.includes(value)} whileTap={reduce?undefined:{scale:.95}} onClick={()=>setDraft(current=>current.includes(value)?current.filter(item=>item!==value):[...current,value])}>
            {axis==="Cor"&&<ColorDot value={value}/>}<span>{value}</span>{draft.includes(value)&&<Check size={14} aria-hidden="true"/>}
          </motion.button>)}
      </div>
      <div className="variant-picker-add"><label>Adicionar outro valor<input maxLength={40} value={extra} onChange={e=>setExtra(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addValue();}}}/></label><button type="button" className="vt-secondary" disabled={!extra.trim()} onClick={addValue}><Plus size={16} aria-hidden="true"/> Adicionar</button></div>
      <footer><button type="button" className="vt-secondary" onClick={()=>setPickerOpen(false)}>Cancelar</button><RippleButton type="button" disabled={axis==="custom"&&(!draftName.trim()||!draft.length||/^(cor|tamanho)$/i.test(draftName.trim()))} onClick={confirmPicker}>Confirmar</RippleButton></footer>
      </div>
    </WorkspaceDrawer>}

    <p role="status">{message}</p>
    {options.length > 0 && <h3>Combinações ({options.length}) · Estoque total: {options.reduce((sum, item) => sum + item.stock, 0)}</h3>}
    {!stockEditable && <p className="variant-stock-guidance" role="note">Os saldos existentes são apenas informativos nesta edição. Para ajustar quantidades, utilize a página Estoque, que registra cada movimentação.</p>}
    {options.length > 0 && stockEditable && <div className="variant-stock-batch">
      <label>Estoque por variação <input type="number" min="0" max="2147483647" step="1"
        value={batchStock} onChange={event => setBatchStock(event.target.value)} onKeyDown={event => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          applyStockToAll();
        }} /></label>
      <button type="button" className="kat-outline" disabled={!canApplyStock} onClick={applyStockToAll}>
        Aplicar estoque a todas
      </button>
    </div>}
    {options.length > 0 && <div className="variant-table-wrap" role="region" aria-label="Combinações" tabIndex={0}>
      <table className="variant-table">
        <thead><tr>{["Variação", "Foto", "Estoque", "Preço (R$)", "SKU", "Ações"].map(label =>
          <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{options.map(option => <tr key={option.id}>
          <th scope="row"><input aria-label={`Nome de ${option.label}`} required maxLength={120} value={option.label}
            onChange={event => update(option.id, { label: event.target.value })} /></th>
          <td>
            {option.photo && <div className="variant-photo">
              <ProductThumbnail src={option.photo} size={36}/>
              <button className="merchant-icon" type="button" aria-label={`Remover foto de ${option.label}`}
                onClick={() => update(option.id, { photo: null })}>×</button>
            </div>}
            {!option.photo && <ProductThumbnail src={cover} size={36} />}
            {countDistinctPhotos(basePhotos,options.filter(v=>v.id!==option.id))<photoLimit?<MediaField db={db} shop={shop} area="product" onUploadChange={onUploadChange} onUploaded={([photo]) => update(option.id, { photo })} />:<small>Limite de fotos atingido</small>}
          </td>
          <td><input aria-label={`Estoque de ${option.label}`} type="number" min="0" max="2147483647" step="1" value={option.stock===0 && stockEditable && !explicitZeros.has(option.id)?"":option.stock}
            disabled={!stockEditable} onChange={event => {
              if(event.target.value==="0")setExplicitZeros(current=>new Set(current).add(option.id));
              else if(event.target.value==="")setExplicitZeros(current=>{const next=new Set(current);next.delete(option.id);return next;});
              update(option.id, { stock: event.target.valueAsNumber || 0 });
            }} /></td>
          <td><input aria-label={`Preço de ${option.label}`} type="number" min="0" max="21474836.47" step="0.01"
            value={option.price_cents == null ? "" : option.price_cents / 100}
            onChange={event => update(option.id, { price_cents: event.target.value === "" ? null : Math.round(event.target.valueAsNumber * 100) })} /></td>
          <td><input aria-label={`SKU de ${option.label}`} maxLength={120} value={option.sku ?? ""}
            onChange={event => update(option.id, { sku: event.target.value })} /></td>
          <td><button className="merchant-icon" type="button" aria-label={`Remover ${option.label}`}
            onClick={() => onChange(current => current.filter(item => item.id !== option.id))}>×</button></td>
        </tr>)}</tbody>
      </table>
    </div>}
  </div>;
}
