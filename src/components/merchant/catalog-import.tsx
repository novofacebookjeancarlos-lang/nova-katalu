import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import { countDistinctPhotos,type MerchantLimits } from "../../features/platform-subscription/merchant-limits";
import { userErrorMessage } from "../../lib/user-errors";
import { useEffect, useState } from "react";
import { ProductThumbnailLabel } from "../../ui/vitrina/product-thumbnail";
import "./catalog-operations.css";
import { FileArchive, Upload } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { readBackup } from "../../lib/catalog-import/archive";
import { uploadImage } from "../../lib/media";

function ImportProductPreview({name,file}:{name:string;file?:File}) {
  const [src,setSrc]=useState<string>();
  useEffect(()=>{if(!file){setSrc(undefined);return;}const url=URL.createObjectURL(file);setSrc(url);return()=>URL.revokeObjectURL(url);},[file]);
  return <ProductThumbnailLabel src={src}>{name}</ProductThumbnailLabel>;
}

export function CatalogImport({ db, shop, refresh, limits }: {
  db: SupabaseClient; shop: string; limits: MerchantLimits; refresh: () => Promise<void>;
}) {
  const [filename, setFilename] = useState("");
  const [backup, setBackup] = useState<Awaited<ReturnType<typeof readBackup>>>();
  const [uploaded, setUploaded] = useState(new Map<string, string>());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  async function select(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setProgress("Verificando o arquivo…");
    setFilename(file.name);
    setBackup(undefined);
    setUploaded(new Map());
    try {
      const { readBackup } = await import("../../lib/catalog-import/archive");
      setBackup(await readBackup(file));
    } catch (problem) {
      setError(userErrorMessage(problem, "Não foi possível ler o arquivo. Confira se o backup está completo e tente novamente."));
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  async function run() {
    if (!backup || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data: previous, error: lookupError } = await db.from("catalog_imports")
        .select("digest").eq("store_id", shop).eq("digest", backup.digest).maybeSingle();
      if (lookupError) throw lookupError;
      if (previous) { setProgress("Este arquivo já foi importado nesta loja."); return; }

      if(limits.maxProducts!==null && limits.productCount+backup.products.length>limits.maxProducts){setError(`A importação ultrapassa o limite de ${limits.maxProducts} produtos do seu plano.`);return;}
      if(backup.products.some(p=>countDistinctPhotos(p.photos,p.variants)>limits.maxPhotos)){setError(`A importação contém produtos acima do limite de ${limits.maxPhotos} fotos.`);return;}
      const urls = new Map(uploaded);
      for (const [path, photo] of backup.photos) {
        if (urls.has(path)) continue;
        setProgress(`Enviando foto ${urls.size + 1} de ${backup.photos.size}…`);
        urls.set(path, await uploadImage(db, shop, "product", photo));
        setUploaded(new Map(urls));
      }
      setProgress("Gravando catálogo…");
      const { data, error } = await db.rpc("import_catalog_backup_with_category_images", {
        shop, backup_digest: backup.digest, category_names: backup.categories,
        category_photos: backup.categoryPhotos.map(({ name, photo }) => ({ name, photo: urls.get(photo) })),
        products: backup.products.map(product => ({
          ...product, photos: product.photos.map(path => urls.get(path)),
          variants: product.variants.map(variant => ({ ...variant, photo: urls.get(variant.photo) ?? null })),
        })),
      });
      if (error) throw error;
      setProgress(data ? `${backup.products.length} produtos importados.` : "Este arquivo já foi importado nesta loja.");
      setBackup(undefined);
      await refresh();
    } catch (problem) {
      setProgress("");
      setError(userErrorMessage(problem, "Não foi possível importar o backup. Confira o arquivo e tente novamente."));
    } finally {
      setBusy(false);
    }
  }

  return <section className="vt-catalog vt-import" aria-label="Importar backup de catálogo">
    <ol className="vt-import-steps" aria-label="Etapas da importação">
      <li aria-current={!backup ? "step" : undefined}>Selecionar arquivo</li>
      <li aria-current={backup ? "step" : undefined}>Conferir e importar</li>
    </ol>
    <div className="vt-surface vt-import-work">
      {!backup ? <>
        <FileArchive size={28} aria-hidden="true" />
        <h2>Escolha um backup</h2>
        <p>Use o ZIP da Katálu com catalogo.json e fotos de produtos, categorias e variações. Até 100 produtos, 100 fotos e 200 variações por produto; ZIP de 25 MB.</p>
        <label className="vt-import-drop" data-dragging={dragging} data-busy={busy}
          onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
          onDrop={event => { event.preventDefault(); setDragging(false); void select(event.dataTransfer.files[0]); }}>
          <Upload size={21} aria-hidden="true" />
          <strong>Arquivo de backup</strong>
          <small>Arraste o arquivo ou escolha no dispositivo</small>
          <input type="file" aria-label="Arquivo de backup" accept=".zip,.json" disabled={busy}
            onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void select(file); }} />
        </label>
      </> : <>
        <div><strong>Arquivo verificado</strong><h2>{filename}</h2></div>
        <dl className="vt-import-summary">
          <div><dt>Produtos</dt><dd>{backup.products.length}</dd></div>
          <div><dt>Categorias</dt><dd>{backup.categories.length}</dd></div>
          <div><dt>Fotos</dt><dd>{backup.photos.size}</dd></div>
          <div><dt>Categorias com foto</dt><dd>{backup.categoryPhotos.length}</dd></div>
        </dl>
        <ul className="vt-import-products">{backup.products.slice(0, 5).map((product, index) => <li key={index}><ImportProductPreview name={product.name} file={backup.photos.get(product.photos[0] || product.variants.find(v=>v.photo)?.photo || "")} /></li>)}</ul>
        <p>Categorias com o mesmo nome serão reaproveitadas. Fotos existentes serão preservadas.</p>
        <div className="vt-actions">
          <button type="button" className="vt-secondary" disabled={busy} onClick={() => { setBackup(undefined); setError(""); setProgress(""); }}>Trocar arquivo</button>
          <button type="button" disabled={busy} onClick={() => void run()}><Upload size={17} aria-hidden="true" /> Importar catálogo</button>
        </div>
      </>}
      <p className="vt-import-progress" role="status">{progress}</p>
      <ActionFeedback kind="error" className="vt-error" message={error}/>
    </div>
  </section>;
}
