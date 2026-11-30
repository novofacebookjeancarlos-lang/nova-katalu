import { useState, type FormEvent } from "react";
import { ArrowLeft, X } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Variant } from "../../lib/catalog";
import { MediaField } from "../media-field";
import { VariantEditor } from "../variant-editor";
import type { Category, MerchantProduct } from "./types";

export function ProductForm({ db, shop, categories, product, copying, close, onSaved }: {
  db: SupabaseClient; shop: string; categories: Category[]; product?: MerchantProduct; copying?: boolean;
  close: () => void; onSaved: () => Promise<void>;
}) {
  const [id] = useState(() => (!copying && product?.id) || crypto.randomUUID());
  const [defaultVariantId] = useState(() => crypto.randomUUID());
  const [photos, setPhotos] = useState(product?.photos ?? []);
  const [options, setOptions] = useState<Variant[]>(() => (product?.variants ?? []).map(variant => copying ? { ...variant, id: crypto.randomUUID(), sku: null } : variant));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [uploads, setUploads] = useState(0);
  const updateUploads = (active: boolean) => setUploads(current => current + (active ? 1 : -1));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploads) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await db.rpc("save_catalog_product_offer", {
        shop, product: id, category: form.get("category") || null,
        product_name: form.get("name"), product_description: form.get("description"),
        promotional_price: form.get("promotion") === "" ? null : Math.round(Number(form.get("promotion")) * 100),
        product_sku: form.get("sku"), product_barcode: form.get("barcode"),
        product_price: Math.round(Number(form.get("price")) * 100), photo_urls: photos,
        options: options.length ? options : [{ id: defaultVariantId, label: "Padrão", stock: Number(form.get("stock")) }],
      });
      if (result.error) { setError(result.error.message); return; }
      await onSaved();
    } catch {
      setError("Não foi possível salvar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="card product-editor">
    <button type="button" className="merchant-back kat-action" onClick={close} disabled={busy || uploads > 0}><ArrowLeft aria-hidden="true" /> Voltar aos produtos</button>
    <h2>{copying ? "Duplicar produto" : product ? "Editar produto" : "Novo produto"}</h2>
    <form className="product-editor-form" onSubmit={save}>
      <fieldset className="product-details" disabled={busy}>
        <legend>Informações do produto</legend>
        <label>Nome <input name="name" required maxLength={120} defaultValue={copying ? `${product?.name.slice(0, 112)} (cópia)` : product?.name} /></label>
        <label>Descrição <textarea name="description" rows={4} defaultValue={product?.description} /></label>
        <div className="form-grid">
          <label>Preço (R$) <input name="price" type="number" min="0" max="21474836.47" step="0.01" required
            defaultValue={product ? (product.price_cents / 100).toFixed(2) : undefined} /></label>
          <label>Preço promocional (R$) <input name="promotion" type="number" min="0" max="21474836.47" step="0.01"
            defaultValue={product?.sale_price_cents == null ? "" : (product.sale_price_cents / 100).toFixed(2)} /></label>
          <label>Categoria <select name="category" defaultValue={product?.category_id ?? ""}>
            <option value="">Sem categoria</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>
        </div>
        <div className="form-grid">
          <label>Código do produto (SKU) <input name="sku" maxLength={120} defaultValue={copying ? "" : product?.sku ?? ""} /></label>
          <label>Código de barras <input name="barcode" maxLength={120} defaultValue={copying ? "" : product?.barcode ?? ""} /></label>
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Fotos</legend>
        {photos.length < 5 && <MediaField db={db} shop={shop} area="product" count={5 - photos.length} onUploadChange={updateUploads}
          onUploaded={urls => setPhotos(current => [...current, ...urls].slice(0, 5))} />}
        <div className="row">{photos.map((url, index) => <div className="merchant-photo" key={url}>
          <img src={url} width={80} height={80} alt={`Foto ${index + 1}`} />
          <button type="button" className="merchant-icon" aria-label={`Remover foto ${index + 1}`}
            onClick={() => setPhotos(current => current.filter(item => item !== url))}><X aria-hidden="true" /></button>
        </div>)}</div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Estoque e variações</legend>
        <VariantEditor db={db} shop={shop} options={options} onChange={setOptions} onUploadChange={updateUploads} />
      </fieldset>
      <div className="product-save">
        {error && <p role="alert">{error}</p>}
        <button disabled={busy || uploads > 0}>{busy ? "Salvando…" : uploads ? "Enviando fotos…" : "Salvar produto"}</button>
      </div>
    </form>
  </section>;
}
