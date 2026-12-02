import { useState, type ChangeEvent } from "react";
import "./catalog-operations.css";
import { FileArchive, Upload } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { readBackup } from "../../lib/catalog-import/archive";
import { uploadImage } from "../../lib/media";

export function CatalogImport({ db, shop, refresh }: {
  db: SupabaseClient; shop: string; refresh: () => Promise<void>;
}) {
  const [filename, setFilename] = useState("");
  const [backup, setBackup] = useState<Awaited<ReturnType<typeof readBackup>>>();
  const [uploaded, setUploaded] = useState(new Map<string, string>());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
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
      setError(problem instanceof Error ? problem.message : "Não foi possível ler o backup.");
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
      if (lookupError) throw new Error(lookupError.message);
      if (previous) { setProgress("Este arquivo já foi importado nesta loja."); return; }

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
      if (error) throw new Error(error.message);
      setProgress(data ? `${backup.products.length} produtos importados.` : "Este arquivo já foi importado nesta loja.");
      setBackup(undefined);
      await refresh();
    } catch (problem) {
      setProgress("");
      setError(problem instanceof Error ? problem.message : "Não foi possível importar o backup.");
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
        <label>Arquivo de backup<input type="file" accept=".zip,.json" disabled={busy} onChange={select} /></label>
      </> : <>
        <div><strong>Arquivo verificado</strong><h2>{filename}</h2></div>
        <dl className="vt-import-summary">
          <div><dt>Produtos</dt><dd>{backup.products.length}</dd></div>
          <div><dt>Categorias</dt><dd>{backup.categories.length}</dd></div>
          <div><dt>Fotos</dt><dd>{backup.photos.size}</dd></div>
          <div><dt>Categorias com foto</dt><dd>{backup.categoryPhotos.length}</dd></div>
        </dl>
        <ul className="vt-import-products">{backup.products.slice(0, 5).map((product, index) => <li key={index}>{product.name}</li>)}</ul>
        <p>Categorias com o mesmo nome serão reaproveitadas. Fotos existentes serão preservadas.</p>
        <div className="vt-actions">
          <button type="button" className="vt-secondary" disabled={busy} onClick={() => { setBackup(undefined); setError(""); setProgress(""); }}>Trocar arquivo</button>
          <button type="button" disabled={busy} onClick={() => void run()}><Upload size={17} aria-hidden="true" /> Importar catálogo</button>
        </div>
      </>}
      <p role="status">{progress}</p>
      {error && <p role="alert" className="vt-error">{error}</p>}
    </div>
  </section>;
}
