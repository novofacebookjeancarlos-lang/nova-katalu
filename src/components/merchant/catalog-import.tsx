import { useState, type ChangeEvent } from "react";
import { Upload } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { readBackup } from "../../lib/catalog-import/archive";
import { uploadImage } from "../../lib/media";

export function CatalogImport({ db, shop, refresh }: {
  db: SupabaseClient; shop: string; refresh: () => Promise<void>;
}) {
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
      const { data, error } = await db.rpc("import_catalog_backup", {
        shop, backup_digest: backup.digest, category_names: backup.categories,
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

  return <section className="card">
    <h2>Importar catálogo</h2>
    <p>Selecione o ZIP de backup da Katálu ou o catalogo.json sem referências a fotos. Até 100 produtos e 25 MB.</p>
    <label>Arquivo de backup <input type="file" accept=".zip,.json" disabled={busy} onChange={select} /></label>
    {backup && <>
      <p>{backup.products.length} produtos · {backup.categories.length} categorias · {backup.photos.size} fotos</p>
      <p>A importação cria produtos e reutiliza categorias com o mesmo nome. Preços promocionais e dados de clientes ficam fora deste formato.</p>
      <button type="button" className="kat-action" disabled={busy} onClick={() => void run()}><Upload aria-hidden="true" /> Importar produtos</button>
    </>}
    <p role="status">{progress}</p>
    {error && <p role="alert">{error}</p>}
  </section>;
}
