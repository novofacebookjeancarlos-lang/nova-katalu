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
      const { error, data } = await db.from("categories").update({ photo })
        .eq("id", category.id).eq("store_id", catalog.id).select("id").single();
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

  return <section className="appearance-card classic-section-editor" id="edit-classic-sections">
    <h2><Image aria-hidden="true" /> Seções do Catálogo clássico</h2>
    <p>Personalize a nova vitrine Clássica sem alterar outros layouts. A prévia usa sua paleta, fontes, logo, banners e capas reais. Os banners do topo usam o gerenciador de Logo e banners.</p>
    <div className="classic-section-inputs">
      <label>Título dos departamentos
        <input maxLength={80} value={current?.departmentTitle ?? ""} placeholder="Compre por departamento"
          onChange={event => save({ departmentTitle: event.target.value })}/>
      </label>
      <label>Título dos produtos
        <input maxLength={80} value={current?.productsTitle ?? ""} placeholder="Compre na loja"
          onChange={event => save({ productsTitle: event.target.value })}/>
      </label>
    </div>
    <h3>Imagens das categorias</h3>
    <p>As categorias com produtos aparecem aqui. Sem capa própria, a vitrine utiliza uma foto do produto da mesma categoria.</p>
    {visible.length ? <div className="classic-category-covers">
      {visible.map(category => {
        const hasOverride = Object.prototype.hasOwnProperty.call(overrides, category.name);
        const cover = hasOverride ? overrides[category.name] : category.photo ?? null;
        const firstSource = categoryImageSources(catalog.products, category.name, cover)[0];
        const pending = savingCategory === category.id;
        return <div className="classic-category-cover-row" key={category.id} aria-busy={pending}>
          <div className="classic-category-cover-preview">
            {firstSource ? <PreviewImage src={firstSource} alt={"Capa de " + category.name}/> : <Image aria-hidden="true"/>}
          </div>
          <div className="classic-category-cover-controls">
            <strong>{category.name}</strong>
            <small>{cover ? "Capa definida" : firstSource ? "Capa automática de produto" : "Sem imagem disponível"}</small>
            <div className="classic-category-cover-actions">
              <MediaField db={db} shop={catalog.id} area="product"
                label={cover ? "Substituir imagem" : "Enviar imagem"}
                onUploadChange={busy => onUploadChange("classic-cover-upload-" + category.id, busy)}
                onUploaded={urls => { if (urls[0]) void saveCover(category, urls[0]); }}/>
              {cover && <button type="button" className="appearance-quiet" disabled={pending}
                onClick={() => void saveCover(category, null)}>
                <Trash2 size={16} aria-hidden="true"/> Remover capa
              </button>}
            </div>
            {errors[category.id] && <p role="alert">{errors[category.id]}</p>}
          </div>
        </div>;
      })}
    </div> : <p>Adicione produtos às categorias para configurar as imagens desta seção.</p>}
    <h3>Banners entre as seções</h3>
    <p>O banner principal continua no topo. Os dois banners abaixo são opcionais e aparecem somente neste layout.</p>
    {([
      { key: "middleBanner" as const, title: "Banner entre coleções", description: "Depois da terceira coleção de produtos, ou da última quando houver menos de três." },
      { key: "bottomBanner" as const, title: "Banner final", description: "Depois da última coleção de produtos." },
    ]).map(({key,title,description}) => <div className="classic-inline-banner" key={key}>
      <strong>{title}</strong>
      <small>{description}</small>
      {current?.[key] && <div className="classic-inline-banner-preview">
        <PreviewImage src={current[key]} alt={title}/>
      </div>}
      <div className="classic-inline-banner-actions">
        <MediaField db={db} shop={catalog.id} area="product"
          label={current?.[key] ? "Trocar banner" : "Enviar banner"}
          onUploadChange={busy => onUploadChange("classic-" + key, busy)}
          onUploaded={urls => { if(urls[0]) save({[key]:urls[0]}); }}/>
        {current?.[key] && <button type="button" className="appearance-quiet" onClick={()=>save({[key]:undefined})}>
          <Trash2 size={16} aria-hidden="true"/> Remover banner
        </button>}
      </div>
    </div>)}
  </section>;
}
