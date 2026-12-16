import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Image, Trash2 } from "lucide-react";
import type { Catalog } from "../../lib/catalog";
import type { Category } from "./types";
import type { LayoutSettings } from "../../features/storefront/config/layout-settings";
import type { UpdateLayoutSettings } from "./layout-settings-patch";
import { categoryImageSources } from "../../features/storefront/shared/resilient-image";
import { PreviewImage } from "../../features/security-foundation/private-preview";
import { MediaField } from "../media-field";
import { Button, Input } from "../../ui";

/** This editor is shown only for the selected classic layout.
 * Titles and optional banners are draft layout settings; category photos are
 * saved to the canonical categories table and appear in public_catalog. */
export function ClassicoSectionsEditor({
  db, catalog, categories, updateLayout, refresh, onCoverChanged, overrides, onUploadChange,
}: {
  db: SupabaseClient;
  catalog: Catalog;
  categories: Category[];
  updateLayout: UpdateLayoutSettings;
  refresh: () => Promise<void>;
  onCoverChanged: (name: string, photo: string | null) => void;
  overrides: Record<string, string | null>;
  onUploadChange: (id: string, busy: boolean) => void;
}) {
  const [savingCategory, setSavingCategory] = useState<string>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { theme } = catalog;
  const current = theme.settingsByLayout?.classico;
  const save = (values: Partial<LayoutSettings>) => updateLayout("classico", values);
  const usedNames = new Set(catalog.products.map(product => product.category).filter(Boolean));
  const visible = categories.filter(category => usedNames.has(category.name));
  async function saveCover(category: Category, photo: string | null) {
    if (savingCategory) return;
    setSavingCategory(category.id);
    onUploadChange("classic-category-save", true);
    setErrors(currentErrors => ({ ...currentErrors, [category.id]: "" }));
    try {
      const { error, data } = await db.rpc("commercial_category_mutation_with_photo",{
          shop:catalog.id,mutation:"edit",category_id:category.id,category_name:null,category_photo:photo
        });
      if (error || !data) throw new Error("Não foi possível salvar a foto da categoria.");
      onCoverChanged(category.name, photo);
      await refresh();
    } catch {
      setErrors(currentErrors => ({ ...currentErrors, [category.id]:
        "Falha ao salvar a imagem. Confira seu acesso e tente novamente." }));
    } finally {
      setSavingCategory(undefined);
      onUploadChange("classic-category-save", false);
    }
  }

  return <section className="pt-editor-panel" id="edit-classic-sections">
    <h2 className="pt-editor-panel-title"><Image className="pt-editor-panel-icon" aria-hidden="true" /> Imagens e textos do Clássico</h2>
    <p className="ui-muted">Aqui você troca imagens e títulos deste modelo. As fotos das categorias são as mesmas em todos os modelos.</p>
    <details className="pt-editor-disclosure"><summary>Títulos da página</summary><div className="pt-editor-form-grid">
      <label className="pt-editor-label">Título das categorias
        <Input maxLength={80} value={current?.departmentTitle ?? ""} placeholder="Compre por departamento"
          onChange={event => save({ departmentTitle: event.target.value })}/>
      </label>
      <label className="pt-editor-label">Título dos produtos
        <Input maxLength={80} value={current?.productsTitle ?? ""} placeholder="Compre na loja"
          onChange={event => save({ productsTitle: event.target.value })}/>
      </label>
    </div></details>
    <details className="pt-editor-disclosure"><summary>Fotos das categorias</summary>
    <p className="ui-muted">As categorias com produtos aparecem aqui. Sem capa própria, a vitrine utiliza uma foto do produto da mesma categoria.</p>
    {visible.length ? <div className="pt-editor-stack">
      {visible.map(category => {
        const hasOverride = Object.prototype.hasOwnProperty.call(overrides, category.name);
        const cover = hasOverride ? overrides[category.name] : category.photo ?? null;
        const firstSource = categoryImageSources(catalog.products, category.name, cover)[0];
        const pending = savingCategory === category.id;
        return <div className="pt-editor-category" key={category.id} aria-busy={pending}>
          <div className="pt-editor-category-image">
            {firstSource ? <PreviewImage className="pt-editor-media-image" src={firstSource} alt={"Capa de " + category.name}/> : <Image aria-hidden="true"/>}
          </div>
          <div className="pt-editor-stack">
            <strong>{category.name}</strong>
            <small className="pt-editor-note">{cover ? "Capa definida" : firstSource ? "Capa automática de produto" : "Sem imagem disponível"}</small>
            <div className="pt-editor-media-actions">
              <MediaField foundation db={db} shop={catalog.id} area="product"
                label={cover ? "Substituir imagem" : "Enviar imagem"}
                onUploadChange={busy => onUploadChange("classic-cover-upload-" + category.id, busy)}
                onUploaded={urls => { if (urls[0]) void saveCover(category, urls[0]); }}/>
              {cover && <Button type="button" disabled={pending}
                onClick={() => void saveCover(category, null)}>
                <Trash2 size={16} aria-hidden="true"/> Remover capa
              </Button>}
            </div>
            {errors[category.id] && <p className="ui-field-error" role="alert">{errors[category.id]}</p>}
          </div>
        </div>;
      })}
    </div> : <p className="ui-muted">Adicione produtos às categorias para configurar as imagens desta seção.</p>}
    </details>
    <details className="pt-editor-disclosure"><summary>Banners no meio e no fim da página</summary>
    <p className="ui-muted">O banner principal continua no topo. Os dois banners abaixo são opcionais e aparecem somente neste layout.</p>
    {([
      { key: "middleBanner" as const, title: "Banner entre coleções", description: "Depois da terceira coleção de produtos." },
      { key: "bottomBanner" as const, title: "Banner final", description: "Depois da última coleção de produtos." },
    ]).map(({key,title,description}) => <div className="pt-editor-media-card" key={key}>
      <strong>{title}</strong>
      <small className="pt-editor-note">{description}</small>
      {current?.[key] && <div className="pt-editor-banner-thumb">
        <PreviewImage className="pt-editor-media-image" src={current[key]} alt={title}/>
      </div>}
      <div className="pt-editor-media-actions">
        <MediaField foundation db={db} shop={catalog.id} area="product"
          label={current?.[key] ? "Trocar banner" : "Enviar banner"}
          onUploadChange={busy => onUploadChange("classic-" + key, busy)}
          onUploaded={urls => { if(urls[0]) save({[key]:urls[0]}); }}/>
        {current?.[key] && <Button type="button" onClick={()=>save({[key]:undefined})}>
          <Trash2 size={16} aria-hidden="true"/> Remover banner
        </Button>}
      </div>
    </div>)}</details>
  </section>;
}
