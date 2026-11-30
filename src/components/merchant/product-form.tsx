import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Camera, ClipboardList, Eye, Layers, Star, Tag, X } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Variant } from "../../lib/catalog";
import { MediaField } from "../media-field";
import { VariantEditor } from "../variant-editor";
import type { Category, MerchantProduct } from "./types";

const sections = [
  ["identity", "Informações", ClipboardList],
  ["photos", "Fotos", Camera],
  ["prices", "Preços", Tag],
  ["stock", "Estoque", Layers],
  ["visibility", "Publicação", Eye],
] as const;
type Section = (typeof sections)[number][0];

export function ProductForm({ db, shop, categories, product, copying, close, onSaved, onboarding }: {
  db: SupabaseClient; shop: string; categories: Category[]; product?: MerchantProduct; copying?: boolean;
  onboarding?: boolean; close: () => void; onSaved: () => Promise<void>;
}) {
  const [id] = useState(() => (!copying && product?.id) || crypto.randomUUID());
  const simpleVariant = product?.variants.length === 1 && product.variants[0].label === "Padrão" &&
    product.variants[0].price_cents == null && !product.variants[0].sku && !product.variants[0].photo &&
    !Object.keys(product.variants[0].attributes ?? {}).length ? product.variants[0] : undefined;
  const [defaultVariantId] = useState(() => (!copying && simpleVariant?.id) || crypto.randomUUID());
  const [section, setSection] = useState<Section>("identity");
  const hasSavedOptions = !copying && Boolean(product?.variants.length && !simpleVariant);
  const [withOptions, setWithOptions] = useState(() => Boolean(product?.variants.length && !simpleVariant));
  const pendingField = useRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    if (!pendingField.current) return;
    pendingField.current.reportValidity();
    pendingField.current = null;
  }, [section]);
  const [name, setName] = useState(copying ? `${product?.name.slice(0, 112)} (cópia)` : product?.name ?? "");
  const [photos, setPhotos] = useState(product?.photos ?? []);
  const [options, setOptions] = useState<Variant[]>(() => (simpleVariant ? [] : product?.variants ?? []).map(variant => copying ? { ...variant, id: crypto.randomUUID(), sku: null } : variant));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [uploads, setUploads] = useState(0);
  const updateUploads = (active: boolean) => setUploads(current => current + (active ? 1 : -1));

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
      if (target === section) invalid.reportValidity();
      else { pendingField.current = invalid; setSection(target); }
      return;
    }
    const form = new FormData(event.currentTarget);
    if (withOptions && !options.length) {
      setSection("stock");
      setError("Gere ao menos uma variação ou desative as opções na seção Informações.");
      return;
    }
    if (form.get("promotion") !== "" && Number(form.get("promotion")) >= Number(form.get("price"))) {
      setSection("prices");
      setError("O preço promocional deve ser menor que o preço normal.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await db.rpc("save_catalog_product_offer", {
        shop, product: id, category: form.get("category") || null,
        product_name: form.get("name"), product_description: form.get("description"),
        promotional_price: form.get("promotion") === "" ? null : Math.round(Number(form.get("promotion")) * 100),
        product_sku: form.get("sku"), product_barcode: form.get("barcode"),
        product_price: Math.round(Number(form.get("price")) * 100), photo_urls: photos,
        options: withOptions ? options : [{ ...simpleVariant, sku: copying ? null : simpleVariant?.sku, id: defaultVariantId, label: "Padrão", stock: Number(form.get("stock")) }],
      });
      if (result.error) { setError(result.error.message); return; }
      await onSaved();
    } catch {
      setError("Não foi possível salvar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const Title = onboarding ? "h2" : "h1";
  return <section className="product-editor">
    <header className="merchant-heading product-editor-heading">
      <div>
        <button type="button" className="merchant-back kat-action" onClick={close} disabled={busy || uploads > 0}><ArrowLeft aria-hidden="true" /> Voltar aos produtos</button>
        <Title>{copying ? "Duplicar produto" : product ? "Editar produto" : "Novo produto"}</Title>
      </div>
      {product && !copying && <span className="merchant-status" data-visible={product.visible}>{product.visible ? "Visível" : "Oculto"}</span>}
    </header>
    <div className="product-editor-layout">
    <nav className="product-editor-nav" aria-label="Seções do editor">
      {sections.map(([key, label, Icon]) => <button key={key} type="button" aria-current={section === key ? "step" : undefined}
        onClick={() => setSection(key)}><Icon size={17} aria-hidden="true" />{key === "stock" && withOptions ? "Variações" : label}</button>)}
    </nav>
    <form className="product-editor-form" noValidate onSubmit={save}>
      <fieldset className="product-editor-section" data-section="identity" hidden={section !== "identity"} disabled={busy}>
        <legend>Informações do produto</legend>
        <label>Nome <input name="name" required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
        <label>Descrição <textarea name="description" rows={5} defaultValue={product?.description} /></label>
        <label>Categoria <select name="category" defaultValue={product?.category_id ?? ""}>
          <option value="">Sem categoria</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select></label>
        <label className="product-option-switch"><input type="checkbox" checked={withOptions} disabled={hasSavedOptions} onChange={event => {
          if (!event.target.checked && options.length && !window.confirm("Salvar sem opções removerá as variações deste produto. Continuar?")) return;
          setWithOptions(event.target.checked);
        }} /> O cliente precisa escolher tamanho, cor ou outra opção</label>
        {hasSavedOptions && <p>Este produto já tem variações cadastradas. Edite suas combinações na seção Variações.</p>}
      </fieldset>
      <fieldset className="product-editor-section" data-section="photos" hidden={section !== "photos"} disabled={busy}>
        <legend>Fotos do produto</legend>
        <p>A primeira foto é a capa do produto. Você pode adicionar até cinco.</p>
        {photos.length < 5 && <MediaField db={db} shop={shop} area="product" count={5 - photos.length} onUploadChange={updateUploads}
          onUploaded={urls => setPhotos(current => [...new Set([...current, ...urls])].slice(0, 5))} />}
        <div className="row">{photos.map((url, index) => <div className="merchant-photo" key={url}>
          <img src={url} width={100} height={100} alt={index === 0 ? "Capa do produto" : `Foto ${index + 1}`} />
          {index > 0 && <button type="button" className="merchant-icon" aria-label={`Usar foto ${index + 1} como capa`}
            onClick={() => setPhotos(current => [url, ...current.filter(item => item !== url)])}><Star aria-hidden="true" /></button>}
          <button type="button" className="merchant-icon" aria-label={`Remover foto ${index + 1}`}
            onClick={() => setPhotos(current => current.filter(item => item !== url))}><X aria-hidden="true" /></button>
        </div>)}</div>
      </fieldset>
      <fieldset className="product-editor-section" data-section="prices" hidden={section !== "prices"} disabled={busy}>
        <legend>Preços</legend>
        <div className="form-grid">
          <label>Preço (R$) <input name="price" type="number" min="0" max="21474836.47" step="0.01" required
            defaultValue={product ? (product.price_cents / 100).toFixed(2) : undefined} /></label>
          <label>Preço promocional (R$) <input name="promotion" type="number" min="0" max="21474836.47" step="0.01"
            defaultValue={product?.sale_price_cents == null ? "" : (product.sale_price_cents / 100).toFixed(2)} /></label>
        </div>
      </fieldset>
      <fieldset className="product-editor-section" data-section="stock" hidden={section !== "stock"} disabled={busy}>
        <legend>{withOptions ? "Tamanhos, cores e opções" : "Estoque do produto"}</legend>
        <div hidden={withOptions}><label>Quantidade em estoque <input name="stock" type="number" min="0" max="2147483647" required
          disabled={withOptions} defaultValue={simpleVariant?.stock ?? 0} /></label></div>
        <div className="form-grid">
          <label>Código do produto (SKU) <input name="sku" maxLength={120} defaultValue={copying ? "" : product?.sku ?? ""} /></label>
          <label>Código de barras <input name="barcode" maxLength={120} defaultValue={copying ? "" : product?.barcode ?? ""} /></label>
        </div>
        <fieldset className="product-variants" hidden={!withOptions} disabled={!withOptions}>
          <legend>Combinações</legend>
          <VariantEditor db={db} shop={shop} options={options} onChange={setOptions} onUploadChange={updateUploads} />
        </fieldset>
      </fieldset>
      <fieldset className="product-editor-section" data-section="visibility" hidden={section !== "visibility"} disabled={busy}>
        <legend>Visibilidade no catálogo</legend>
        <p>{product && !copying
          ? product.visible ? "Este produto está visível no catálogo." : "Este produto está oculto no catálogo."
          : "Ao criar, o produto ficará visível no catálogo publicado."}</p>
        <p>Você pode alterar a visibilidade pela lista de produtos.</p>
      </fieldset>
      <div className="product-save">
        {error && <p role="alert">{error}</p>}
        <button disabled={busy || uploads > 0}>{busy ? "Salvando…" : uploads ? "Enviando fotos…" : product && !copying ? "Salvar alterações" : "Criar produto"}</button>
      </div>
    </form>
    <aside className="product-editor-preview" aria-label="Prévia da capa">
      <div className="product-preview-media">
        {photos[0] ? <img src={photos[0]} alt="Capa do produto" /> : <Camera size={28} strokeWidth={1.5} aria-hidden="true" />}
      </div>
      <div className="product-preview-copy">
        <span>Prévia da capa</span>
        <strong>{name.trim() || "Produto sem nome"}</strong>
        {!photos.length && <button type="button" onClick={() => setSection("photos")}>Adicionar foto</button>}
      </div>
    </aside>
    </div>
  </section>;
}
