import {RailViewsEditor} from "./rail-views-editor";
import {validRailViews,availableRailViews,validRailColorways} from "../../lib/rail-view-metadata";
import { PreviewImage } from "../../features/security-foundation/private-preview";
import { countDistinctPhotos } from "../../features/platform-subscription/merchant-limits";
import {permittedPhotoEdit} from "../../features/commerce/photo-capacity.ts";
import {readOperationalDecision} from "../../features/commerce/operational-authority";
import {commercialMessages} from "../../features/commerce/operation-contract";
import { ResilientImage } from "../../features/storefront/shared/resilient-image";
import { UiIsland, Button, Input, Select, Textarea, Badge, InlineNotice as InlineStatus, Card, Stack } from "../../ui";
import { EntityIdentity, WorkspaceActions } from "../../ui/patterns/layout";
import { userErrorMessage } from "../../lib/user-errors";
import {motion,AnimatePresence,useReducedMotion} from "motion/react";
import { ProductEditorActions } from "./product-editor-actions";
import { useActionLock } from "../../ui/vitrina/primitives";
import { money } from "../../lib/brand";
import { useState, useEffect, useLayoutEffect, useRef, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Camera, Check, ClipboardList, Eye, EyeOff, Layers, Save, Tag, Trash2 } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MediaField } from "../media-field";
import { VariantEditor } from "../variant-editor";
import type { Category, MerchantProduct } from "./types";
import { productSections, useProductDraft } from "./product-draft";
import { emptyMeasures,measuresFromRow,readShippingMeasures,ShippingMeasureFields,type ShippingMeasures } from "./product-shipping-fields";
import { Ruler } from "lucide-react";

const sections = [
  ["identity", "Informações", ClipboardList],
  ["photos", "Fotos", Camera],
  ["prices", "Preços", Tag],
  ["stock", "Estoque", Layers],
  ["shipping", "Peso e dimensões", Ruler],
  ["visibility", "Publicação", Eye],
] as const;
type Section = (typeof sections)[number][0];

type ProductDraftViolation = {section: Section; message: string};

/** Pure validation; navigation and focus stay in the editor, and no RPC is issued on failure. */
function productDraftViolation(form: FormData, needsOptions: boolean, optionCount: number): ProductDraftViolation | null {
  if (needsOptions && optionCount === 0)
    return {section:"stock",message:"Gere ao menos uma variação ou desative as opções na seção Informações."};
  if (form.get("promotion") !== "" && Number(form.get("promotion")) >= Number(form.get("price")))
    return {section:"prices",message:"O preço promocional deve ser menor que o preço normal."};
  return null;
}

export function ProductForm({ db, shop, categories, product, copying, close, onSaved, onboarding, photoLimit }: {
  db: SupabaseClient; shop: string; categories: Category[]; product?: MerchantProduct; copying?: boolean;
  photoLimit: number; onboarding?: boolean; close: () => void; onSaved: () => Promise<void>;
}) {
  const reduce=useReducedMotion();
  const simpleVariant = product?.variants.length === 1 && product.variants[0].label === "Padrão" &&
    product.variants[0].price_cents == null && !product.variants[0].sku && !product.variants[0].photo &&
    !Object.keys(product.variants[0].attributes ?? {}).length ? product.variants[0] : undefined;
  const hasSavedOptions = !copying && Boolean(product?.variants.length && !simpleVariant);
  const editingExisting = Boolean(product && !copying);
  const { draft, change, clear, changed } = useProductDraft(shop, product, !!copying, simpleVariant);
  const { id, defaultVariantId, section, withOptions, name, price, promotion, category, photos, options } = draft;
  const photoCount=countDistinctPhotos(photos,withOptions?options:[]);
  const originalPhotoCount=editingExisting&&product?countDistinctPhotos(product.photos,product.variants):0;
  const [currentPhotoLimit,setCurrentPhotoLimit]=useState(photoLimit);
  const remainingPhotos=Math.max(0,currentPhotoLimit-photoCount);
  // Current capabilities are never cached across a new operation; this is only
  // the UI preview. The canonical writer rechecks rights and quotas in SQL.
  useEffect(()=>{
    let active=true;
    const refresh=()=>{void readOperationalDecision(db,shop,"catalog.product.write").then(right=>{
      if(active&&right.allowed&&right.limits)setCurrentPhotoLimit(right.limits.maxPhotosPerProduct);
    });};
    refresh();window.addEventListener("focus",refresh);
    return ()=>{active=false;window.removeEventListener("focus",refresh);};
  },[db,shop]);
  const nextSection = productSections[productSections.indexOf(section) + 1];
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock=useActionLock();

  const [measures,setMeasures]=useState(emptyMeasures);
  const originalMeasures=useRef(emptyMeasures);
  const [measuresLoading,setMeasuresLoading]=useState(Boolean(product));
  const [measuresError,setMeasuresError]=useState("");
  useEffect(()=>{
    let active=true;
    if(!product){setMeasuresLoading(false);return;}
    setMeasuresLoading(true);
    void db.from("storefront_shipping_products").select("width_cm,height_cm,length_cm,weight_kg").eq("store_id",shop).eq("product_id",product.id).maybeSingle().then(({data,error})=>{
      if(!active)return;
      if(error)setMeasuresError("Não foi possível carregar as medidas existentes. Reabra o editor para alterá-las.");
      else{const values=measuresFromRow(data);originalMeasures.current=values;setMeasures(values);}
      setMeasuresLoading(false);
    },()=>{if(active){setMeasuresError("Não foi possível carregar as medidas existentes.");setMeasuresLoading(false);}});
    return()=>{active=false;};
  },[db,shop,product?.id]);
  const [uploads, setUploads] = useState(0);
  const updateUploads = (active: boolean) => setUploads(current => current + (active ? 1 : -1));

  const invalidField = useRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const field = invalidField.current;
    if (!field) return;
    invalidField.current = null;
    field.focus();
    field.reportValidity();
  }, [section]);

  function navigateSection(key: Section) {
    change("section", key);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploads) return;
    const invalid = [...event.currentTarget.elements].find(
      (element): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
        (element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) &&
        element.willValidate && !element.validity.valid,
    );
    if (invalid) {
      const target = invalid.closest<HTMLElement>("[data-section]")?.dataset.section as Section;
      if (target && target !== section) {
        invalidField.current = invalid;
        navigateSection(target);
      } else {
        invalid.focus();
        invalid.reportValidity();
      }
      return;
    }
    const form = new FormData(event.currentTarget);
    // Local checks are advisory; paid upgrades and races are decided by a fresh
    // commercial authority read and the atomic database writer.
    const violation = productDraftViolation(form, withOptions, options.length);
    if (violation) {
      navigateSection(violation.section);
      setError(violation.message);
      return;
    }
    if(!validRailViews(draft.railViews,photos)){
      navigateSection("photos");setError("Confira as vistas da arara: escolha frente e costas distintas de cada cor, sem repetir fotos.");return;
    }
    if(withOptions&&!validRailColorways(draft.railViews,options)){
      navigateSection("photos");setError("Vincule cada cor à sua foto frontal nas variações, ou remova as associações de vistas incompletas.");return;
    }
    let shippingMeasures:ShippingMeasures|null=null;
    try{
      const shippingChanged=copying||JSON.stringify(measures)!==JSON.stringify(originalMeasures.current);
      if(shippingChanged){
        shippingMeasures=readShippingMeasures(measures);
        if(!shippingMeasures&&Object.values(originalMeasures.current).some(Boolean)&&!copying)throw Error("Informe as quatro medidas para alterar o frete.");
      }
    }catch(e){navigateSection("shipping");setError(e instanceof Error?e.message:"Confira as medidas.");return;}
    if(!lock.acquire())return;
    setBusy(true);
    setError("");
    try {
      const right=await readOperationalDecision(db,shop,"catalog.product.write");
      if(!right.allowed||!right.limits){setError(commercialMessages[right.code??"COMMERCIAL_NOT_READY"]);return;}
      if(!permittedPhotoEdit(photoCount,originalPhotoCount,right.limits.maxPhotosPerProduct,editingExisting)){
        setError("O novo limite não permite aumentar as fotos. Você pode manter ou reduzir as existentes.");return;
      }
      if(withOptions&&options.length>200){setError("O produto ultrapassa o limite técnico de 200 variações.");return;}
      const withRail=Boolean(draft.railViews.length||product?.rail_views?.length);
      const result = await db.rpc(withRail?"save_catalog_product_with_rail_views":"save_catalog_product_with_subcategory", {
        shop, product: id, category: form.get("category") || null,
        subcategory: form.get("subcategory") || null,
        product_name: form.get("name"), product_description: form.get("description"),
        promotional_price: form.get("promotion") === "" ? null : Math.round(Number(form.get("promotion")) * 100),
        product_cost: form.get("cost") === "" ? null : Math.round(Number(form.get("cost")) * 100),
        product_sku: form.get("sku"), product_barcode: form.get("barcode"),
        product_price: Math.round(Number(form.get("price")) * 100), photo_urls: photos,
        options: withOptions ? options : [{ ...simpleVariant, sku: copying ? null : simpleVariant?.sku, id: defaultVariantId, label: "Padrão", stock: Number(form.get("stock")) }],
        measures:shippingMeasures, featured_launch:draft.featuredLaunch,
        ...(withRail?{views:draft.railViews}:{}),
      });
      if (result.error) { setError(userErrorMessage(result.error, "Não foi possível salvar o produto. Confira os campos e tente novamente.")); return; }
      clear();
      await onSaved();
    } catch {
      setError("Não foi possível salvar. Tente novamente.");
    } finally {
      lock.release();setBusy(false);
    }
  }

  const Title = onboarding ? "h2" : "h1";
  return <UiIsland><section className="pt-stack" data-product-editor>
    <header className="pt-page-header">
      <div className="pt-page-copy">
        <Button className="pt-product-back" type="button" variant="secondary" onClick={close} disabled={busy || uploads > 0}><ArrowLeft size={16} aria-hidden="true" /> Produtos</Button>
        <Title className="pt-page-title">{copying ? "Duplicar produto" : product ? "Editar produto" : "Novo produto"}</Title>{name.trim() && <EntityIdentity image={<ResilientImage sources={[photos[0]||options.find(v=>v.photo)?.photo||""]} alt="" className="pt-entity-image" fallback={<Camera aria-hidden="true"/>}/>}>{name}</EntityIdentity>}<p>Os campos com * são obrigatórios.</p>
      </div>
      <ProductEditorActions formId={`editor-${id}`} busy={busy} uploads={uploads} changed={changed} onClose={close} onDiscard={()=>{clear();close();}}/>
    </header>
    {error && <InlineStatus tone="danger">{error}</InlineStatus>}
    <div className="pt-product-layout">
    <nav className="pt-product-nav" aria-label="Seções do editor">
      {sections.map(([key, label, Icon]) => <Button key={key} className="pt-product-step" variant={section===key?"primary":"secondary"} data-id={key} type="button" aria-current={section === key ? "step" : undefined}
        onClick={() => navigateSection(key)}><Icon size={17} aria-hidden="true" /> {key === "stock" && withOptions ? "Variações" : label}</Button>)}
    </nav>
    <form id={`editor-${id}`} className="pt-product-form" noValidate onSubmit={save}>
      <fieldset className="pt-product-fields" data-section="identity" hidden={section !== "identity"} id={`product-${id}-identity`} disabled={busy}>
        <legend className="ui-sr-only">Informações do produto</legend><h2 className="pt-editor-legend" aria-hidden="true">Informações do produto</h2>
        <label className="pt-form-label"><span>Nome<span className="ui-required" aria-hidden="true">*</span></span><Input name="name" required maxLength={120} value={name} onChange={event => change("name", event.target.value)} /></label>
        <label className="pt-form-label">Descrição <Textarea name="description" rows={5} value={draft.description} onChange={event => change("description", event.target.value)} /></label>
        <label className="pt-form-label">Categoria <Select name="category" value={category} onChange={event => {change("category", event.target.value);change("subcategory", "");}}>
          <option value="">Sem categoria</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </Select></label>
        <label className="pt-form-label">Subcategoria (opcional)<Select name="subcategory" value={categories.find(item=>item.id===category)?.subcategories?.some(item=>item.id===draft.subcategory)?draft.subcategory:""} disabled={!category} onChange={event=>change("subcategory",event.target.value)}><option value="">Sem subcategoria</option>{(categories.find(item=>item.id===category)?.subcategories??[]).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
        <label className="ui-choice"><input className="ui-choice-input" type="checkbox" checked={withOptions} disabled={hasSavedOptions} onChange={event => {
          if (!event.target.checked && options.length && !window.confirm("Salvar sem opções removerá as variações deste produto. Continuar?")) return;
          change("withOptions", event.target.checked);
        }} /> O cliente precisa escolher tamanho, cor ou outra opção</label>
        {hasSavedOptions && <InlineStatus>Este produto já tem variações cadastradas. Edite suas combinações na seção Variações.</InlineStatus>}
      </fieldset>
      <fieldset className="pt-product-fields" data-section="photos" hidden={section !== "photos"} id={`product-${id}-photos`} disabled={busy}>
        <legend className="ui-sr-only">Fotos do produto</legend><h2 className="pt-editor-legend" aria-hidden="true">Fotos do produto</h2>
        <InlineStatus>A primeira foto é a capa. {photoCount} / {currentPhotoLimit} fotos utilizadas, incluindo variações.</InlineStatus>
        <div className="pt-product-photos"><AnimatePresence initial={false}>{photos.map((url, index) => <motion.div layout={!reduce&&photos.length<=30} initial={reduce?false:{opacity:0,scale:.96}} animate={{opacity:1,scale:1}} exit={{opacity:0}} className="pt-editor-media" key={url}>
          <PreviewImage className="pt-editor-media-image" src={url} width={160} height={140} alt={index === 0 ? "Capa do produto" : `Foto ${index + 1}`} />
          {index === 0 && <span className="ui-badge">✓ Capa</span>}
          {index > 0 && <Button type="button" variant="secondary" aria-label={`Usar foto ${index + 1} como capa`}
            onClick={() => change("photos", current => [url, ...current.filter(item => item !== url)])}><Check size={14} aria-hidden="true"/> Definir capa</Button>}
          <Button type="button" variant="danger" aria-label={`Remover foto ${index + 1}`}
            onClick={() => {const next=photos.filter(item=>item!==url);change("photos",next);change("railViews",availableRailViews(draft.railViews,next));}}><Trash2 size={16} aria-hidden="true" /></Button>
        </motion.div>)}</AnimatePresence>
        {photoCount>currentPhotoLimit&&<InlineStatus tone="warning">Você tem {photoCount} fotos, mas sua loja permite exibir {currentPhotoLimit}. As excedentes permanecem salvas e privadas. Fale com o parceiro para ampliar o limite.</InlineStatus>}
        {remainingPhotos===0&&<p>Limite de fotos atingido. Fale com o parceiro para solicitar mais fotos.</p>}
        {remainingPhotos > 0 && <div className="pt-editor-media"><MediaField foundation db={db} shop={shop} area="product" count={remainingPhotos} onUploadChange={updateUploads}
          onUploaded={urls => change("photos", current => [...new Set([...current, ...urls])])} /></div>}
        </div>
        <RailViewsEditor photos={photos} views={draft.railViews} onChange={value=>change("railViews",value)}/>
      </fieldset>
      <fieldset className="pt-product-fields" data-section="prices" hidden={section !== "prices"} id={`product-${id}-prices`} disabled={busy}>
        <legend className="ui-sr-only">Preços</legend><h2 className="pt-editor-legend" aria-hidden="true">Preços</h2>
        <div className="pt-form-grid">
          <label className="pt-form-label"><span>Preço (R$)<span className="ui-required" aria-hidden="true">*</span></span><Input name="price" type="number" min="0" max="21474836.47" step="0.01" required
            value={price} onChange={event => change("price", event.target.value)} /></label>
          <label className="pt-form-label">Custo unitário (R$) <Input name="cost" type="number" min="0" max="21474836.47" step="0.01"
            value={draft.cost} onChange={event => change("cost", event.target.value)} /></label>
          <label className="pt-form-label">Preço promocional (R$) <Input name="promotion" type="number" min="0" max="21474836.47" step="0.01"
            value={promotion} onChange={event => change("promotion", event.target.value)} /></label>
        </div>
      </fieldset>
      <fieldset className="pt-product-fields" data-section="stock" hidden={section !== "stock"} id={`product-${id}-stock`} disabled={busy}>
        <legend className="ui-sr-only">{withOptions ? "Tamanhos, cores e opções" : "Estoque do produto"}</legend><h2 className="pt-editor-legend" aria-hidden="true">{withOptions ? "Tamanhos, cores e opções" : "Estoque do produto"}</h2>
        <div hidden={withOptions}><label className="pt-form-label"><span>{editingExisting ? "Saldo atual (somente leitura)" : "Estoque inicial"}{!editingExisting&&!withOptions&&<span className="ui-required" aria-hidden="true">*</span>}</span><Input name="stock" type="number" min="0" max="2147483647" step="1"
          disabled={withOptions || editingExisting} required={!editingExisting && !withOptions} value={draft.stock} onChange={event => change("stock", event.target.value)} /></label></div>
        <div className="pt-form-grid">
          <label className="pt-form-label">Código do produto (SKU) <Input name="sku" maxLength={120} value={draft.sku} onChange={event => change("sku", event.target.value)} /></label>
          <label className="pt-form-label">Código de barras <Input name="barcode" maxLength={120} value={draft.barcode} onChange={event => change("barcode", event.target.value)} /></label>
        </div>
        {editingExisting && <InlineStatus>A edição de nome, preço, descrição e fotos não altera o estoque. Movimente os saldos na página Estoque para registrar o histórico.</InlineStatus>}
        {product?.variants.some(variant=>variant.bulk_regular_price_cents!=null)&&<InlineStatus>As variações com preço próprio podem estar em promoção em massa. O preço exibido abaixo é o preço atual; para restaurar todos os preços normais, use Remover promoções na edição em massa.</InlineStatus>}
        <fieldset className="pt-form-fieldset" hidden={!withOptions} disabled={!withOptions}>
          <legend className="ui-sr-only">Combinações</legend><h2 className="pt-editor-legend" aria-hidden="true">Combinações</h2>
          <VariantEditor basePhotos={photos} photoLimit={currentPhotoLimit} cover={photos[0]} db={db} shop={shop} options={options} stockEditable={!editingExisting} onChange={value => change("options", value)} onUploadChange={updateUploads} />
        </fieldset>
      </fieldset>
      <fieldset className="pt-product-fields" data-section="shipping" hidden={section !== "shipping"} id={`product-${id}-shipping`} disabled={busy||measuresLoading||!!measuresError}>
        <legend className="ui-sr-only">Peso e dimensões para frete</legend><h2 className="pt-editor-legend" aria-hidden="true">Peso e dimensões para frete</h2>
        <p>Informe o peso em kg e as dimensões em cm do produto com a embalagem. Essas informações são usadas pelo Melhor Envio no cálculo do frete.</p>
        {measuresLoading?<InlineStatus>Carregando medidas…</InlineStatus>:measuresError?<InlineStatus tone="danger">{measuresError}</InlineStatus>:<ShippingMeasureFields values={measures} change={(key,value)=>setMeasures(old=>({...old,[key]:value}))}/>}
        <p>Opcional para cadastrar o produto. Preencha as quatro medidas antes de oferecer entrega pelo Melhor Envio.</p>
      </fieldset>
      <fieldset className="pt-product-fields" data-section="visibility" hidden={section !== "visibility"} id={`product-${id}-visibility`} disabled={busy}>
        <legend className="ui-sr-only">Visibilidade no catálogo</legend><h2 className="pt-editor-legend" aria-hidden="true">Visibilidade no catálogo</h2>
        <div className="pt-editor-panel" role="status" data-visible={!editingExisting || !!product?.visible}>
          <span className="pt-editor-panel-icon">{editingExisting && !product?.visible ? <EyeOff size={22} aria-hidden="true"/> : <Eye size={22} aria-hidden="true"/>}</span>
          <div className="pt-editor-stack">
            <strong>{editingExisting ? product?.visible ? "Visível no catálogo" : "Oculto no catálogo" : "Visível após salvar"}</strong>
            <p>{editingExisting ? product?.visible ? "Os clientes podem encontrar este produto na sua vitrine publicada." : "Este produto não aparece para os clientes na vitrine." : "Ao criar, o produto ficará visível no catálogo publicado."}</p>
            <p className="ui-muted">Para alterar a visibilidade, acesse a lista de produtos.</p>
          </div>
        </div>
        <label className="pt-picker-option">
          <input className="ui-choice-input" name="featured_launch" type="checkbox" checked={draft.featuredLaunch}
            onChange={event => change("featuredLaunch",event.target.checked)} />
          <span className="pt-entity-copy">
            <strong>Exibir em Lançamentos (Vitrine V2)</strong>
            <small>Marque para destacar este produto na seção Lançamentos da loja. São exibidos até 16 produtos marcados e visíveis no catálogo.</small>
          </span>
        </label>
      </fieldset>
      <div className="pt-workspace-actions">
        {nextSection ? <Button type="button" variant="primary" disabled={busy} onClick={() => navigateSection(nextSection)}>
          Próximo <ArrowRight size={16} aria-hidden="true"/>
        </Button> : <Button type="submit" variant="primary" busy={busy} feedback={{busyLabel:"Salvando…"}} disabled={uploads > 0}>
          <Save size={16} aria-hidden="true"/>{uploads ? "Enviando fotos…" : product && !copying ? "Salvar alterações" : "Criar produto"}
        </Button>}
      </div>
    </form>
    <aside className="pt-product-preview" aria-label="Prévia da capa">
      <h2>Prévia na vitrine</h2>
      <div className="pt-product-preview-image">
        <ResilientImage sources={[photos[0]||options.find(v=>v.photo)?.photo||""]} alt="Capa do produto" className="pt-entity-image" fallback={<Camera aria-hidden="true"/>}/>
      </div>
      <div className="pt-editor-stack">
        <span>{[categories.find(item => item.id === category)?.name,categories.find(item=>item.id===category)?.subcategories?.find(item=>item.id===draft.subcategory)?.name].filter(Boolean).join(" / ")}</span>
        <strong>{name.trim() || "Produto sem nome"}</strong>
        {price !== "" && <div className="pt-money">
          {promotion !== "" && Number(promotion) < Number(price) ? <>
            <del>{money(Math.round(Number(price) * 100))}</del><b>{money(Math.round(Number(promotion) * 100))}</b>
          </> : <b>{money(Math.round(Number(price) * 100))}</b>}
        </div>}
        {!photos.length && <Button type="button" variant="secondary" onClick={() => navigateSection("photos")}><Camera size={16} aria-hidden="true"/> Adicionar foto</Button>}
      </div>
    </aside>
    </div>
  </section></UiIsland>;
}

