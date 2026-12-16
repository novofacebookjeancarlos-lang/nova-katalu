import { countDistinctPhotos } from "../features/platform-subscription/merchant-limits";
import { ResilientImage } from "../features/storefront/shared/resilient-image";
import { UiIsland, Button, Input, Field, DataList, Dialog, InlineNotice as InlineStatus, Card, Stack } from "../ui";
import { EntityIdentity, WorkspaceActions } from "../ui/patterns/layout";
import { useState, type Dispatch, type SetStateAction } from "react";
import { motion,useReducedMotion } from "motion/react";
import { Search,Check,Plus,Palette,Ruler,SlidersHorizontal } from "lucide-react";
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
  return color ? <span className="pt-variant-dot" aria-hidden="true" style={{ backgroundColor: color }} /> : null;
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
  // Existing variants show their actual zero stock. New combinations stay blank until defined.
  const [stockWasEntered,setStockWasEntered]=useState<Set<string>>(()=>new Set(options.map(item=>item.id)));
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
    setStockWasEntered(current=>new Set([...current,...options.map(item=>item.id)]));
    setMessage(`Estoque aplicado a ${options.length} variações.`);
  }

  return <div className="pt-editor-stack">
    <p>Escolha as opções que você vende e gere uma combinação para cada conjunto.</p>
    <div className="pt-workspace-actions">
      <Button type="button" variant="secondary" onClick={() => openPicker("Tamanho")}><Ruler size={17} aria-hidden="true"/> Adicionar Tamanho</Button>
      <Button type="button" variant="secondary" onClick={() => openPicker("Cor")}><Palette size={17} aria-hidden="true"/> Adicionar Cor</Button>
      <Button type="button" variant="secondary" onClick={() => openPicker("custom")}><SlidersHorizontal size={17} aria-hidden="true"/> Outra variação</Button>
    </div>
    {([["Tamanho", sizes, setSizes], ["Cor", colors, setColors]] as const).map(([label, options, setOptions]) => options.length > 0 &&
      <div key={label} className="pt-editor-stack"><strong>{label} ({options.length})</strong><div className="pt-workspace-actions">
        {options.map(value => <Button key={value}  type="button" aria-label={`Remover ${value} de ${label}`}
          onClick={() => setOptions(current => current.filter(item => item !== value))}>{label === "Cor" && <ColorDot value={value} />}{value} ×</Button>)}
      </div></div>)}
    {attributeName && <p><strong>{attributeName}</strong> {attributeValues}</p>}
    <Button type="button" variant="primary" disabled={!sizes.length && !colors.length && !attributeValues} onClick={generate}>Gerar combinações</Button>
    {pickerOpen&&<Dialog open title={axis==="Tamanho"?"Escolher tamanhos":axis==="Cor"?"Escolher cores":"Outra variação"} description="Selecione os valores que o cliente poderá escolher." busy={false} onClose={()=>setPickerOpen(false)}>
      <div className="pt-editor-stack">
      {axis==="custom"&&<label className="pt-form-label">Nome da opção<Input maxLength={40} value={draftName} onChange={event=>setDraftName(event.target.value)} placeholder="Material, sabor ou voltagem"/></label>}
      <div className="pt-workspace-actions"><strong>{draft.length} selecionado{draft.length===1?"":"s"}</strong>{draft.length>0&&<Button type="button"  onClick={()=>setDraft([])}>Limpar seleção</Button>}</div>
      {axis!=="custom"&&<label className="pt-form-label"><Search size={17} aria-hidden="true"/><Input type="search" aria-label={axis==="Cor"?"Buscar cor":"Buscar tamanho"} value={query} onChange={e=>setQuery(e.target.value)} placeholder={axis==="Cor"?"Buscar cor":"Buscar tamanho"}/></label>}
      <div className="pt-variant-grid" data-axis={axis}>
        {[...new Set([...(axis==="custom"?[]:presets[axis]),...draft])].filter(value=>value.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"))).map(value=>
          <Button type="button" key={value} variant={draft.includes(value)?"primary":"secondary"} aria-pressed={draft.includes(value)} onClick={()=>setDraft(current=>current.includes(value)?current.filter(item=>item!==value):[...current,value])}>
            {axis==="Cor"&&<ColorDot value={value}/>}<span>{value}</span>{draft.includes(value)&&<Check size={14} aria-hidden="true"/>}
          </Button>)}
      </div>
      <div className="pt-workspace-actions"><label className="pt-form-label">Adicionar outro valor<Input maxLength={40} value={extra} onChange={e=>setExtra(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addValue();}}}/></label><Button type="button" className="vt-secondary" disabled={!extra.trim()} onClick={addValue}><Plus size={16} aria-hidden="true"/> Adicionar</Button></div>
      <WorkspaceActions><Button type="button" className="vt-secondary" onClick={()=>setPickerOpen(false)}>Cancelar</Button><Button type="button" variant="primary" disabled={axis==="custom"&&(!draftName.trim()||!draft.length||/^(cor|tamanho)$/i.test(draftName.trim()))} onClick={confirmPicker}>Confirmar</Button></WorkspaceActions>
      </div>
    </Dialog>}

    <p role="status">{message}</p>
    {options.length > 0 && <p className="ui-muted">Combinações ({options.length}) · Estoque total: {options.reduce((sum, item) => sum + item.stock, 0)}</p>}
    {!stockEditable && <InlineStatus>Os saldos existentes são apenas informativos nesta edição. Para ajustar quantidades, utilize a página Estoque, que registra cada movimentação.</InlineStatus>}
    {options.length > 0 && stockEditable && <div className="pt-workspace-actions">
      <label className="pt-form-label">Estoque por variação <Input type="number" min="0" max="2147483647" step="1"
        value={batchStock} onChange={event => setBatchStock(event.target.value)} onKeyDown={event => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          applyStockToAll();
        }} /></label>
      <Button type="button" className="kat-outline" disabled={!canApplyStock} onClick={applyStockToAll}>
        Aplicar estoque a todas
      </Button>
    </div>}
    {options.length>0&&<div role="region" aria-label="Combinações"><DataList caption="Combinações" rows={options} rowKey={option=>option.id} columns={[
      {key:"name",label:"Variação",render:option=><Input aria-label={`Nome de ${option.label}`} required maxLength={120} value={option.label} onChange={event=>update(option.id,{label:event.target.value})}/>},
      {key:"photo",label:"Foto",render:option=><div className="pt-editor-stack"><span className="pt-entity-thumb"><ResilientImage sources={[option.photo||cover||""]} alt="" className="pt-entity-image" fallback={<Palette aria-hidden="true"/>}/></span>{option.photo&&<Button aria-label={`Remover foto de ${option.label}`} onClick={()=>update(option.id,{photo:null})}>Remover foto</Button>}{countDistinctPhotos(basePhotos,options.filter(v=>v.id!==option.id))<photoLimit?<MediaField foundation db={db} shop={shop} area="product" onUploadChange={onUploadChange} onUploaded={([photo])=>update(option.id,{photo})}/>:<small>Limite de fotos atingido</small>}</div>},
      {key:"stock",label:"Estoque",render:option=><Input aria-label={`Estoque de ${option.label}`} type="number" min="0" max="2147483647" step="1" value={stockEditable&&option.stock===0&&!stockWasEntered.has(option.id)?"":option.stock} disabled={!stockEditable} onChange={event=>{setStockWasEntered(current=>{const next=new Set(current);if(event.target.value==="")next.delete(option.id);else next.add(option.id);return next;});update(option.id,{stock:event.target.valueAsNumber||0});}}/>},
      {key:"price",label:"Preço (R$)",render:option=><Input aria-label={`Preço de ${option.label}`} type="number" min="0" max="21474836.47" step="0.01" value={option.price_cents==null?"":option.price_cents/100} onChange={event=>update(option.id,{price_cents:event.target.value===""?null:Math.round(event.target.valueAsNumber*100)})}/>},
      {key:"sku",label:"SKU",render:option=><Input aria-label={`SKU de ${option.label}`} maxLength={120} value={option.sku??""} onChange={event=>update(option.id,{sku:event.target.value})}/>},
      {key:"action",label:"Ações",render:option=><Button variant="danger" aria-label={`Remover ${option.label}`} onClick={()=>onChange(current=>current.filter(item=>item.id!==option.id))}>Remover</Button>}
    ]}/></div>}
  </div>;
}
