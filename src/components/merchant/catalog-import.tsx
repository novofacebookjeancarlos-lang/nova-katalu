import {useActionLock} from "../../lib/action-lock";
import {ActionFeedback} from "../../ui/primitives/surface";
import {useActionNotification as useFeedbackNotification} from "../../lib/action-feedback-state";
import { countDistinctPhotos,type MerchantLimits } from "../../features/platform-subscription/merchant-limits";
import {readOperationalDecision} from "../../features/commerce/operational-authority.ts";
import {commercialMessages} from "../../features/commerce/operation-contract.ts";
import { userErrorMessage } from "../../lib/user-errors";
import { useEffect, useState } from "react";
import { ResilientImage } from "../../features/storefront/shared/resilient-image";
import { UiIsland, Button, Card, Badge, PageHeader, Stack } from "../../ui";
import { EntityIdentity, WorkspaceActions } from "../../ui/patterns/layout";
import { FileArchive, Upload, Package } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { readBackup } from "../../lib/catalog-import/archive";
import {uploadImportImage,cancelImportImages} from "../../lib/media";
import {planCatalogImportBatches} from "../../lib/catalog-import/chunks";
import {uploadMissingImportPhotos} from "../../lib/catalog-import/parallel";

function ImportProductPreview({name,file}:{name:string;file?:File}) {
  const [src,setSrc]=useState<string>();
  useEffect(()=>{if(!file){setSrc(undefined);return;}const url=URL.createObjectURL(file);setSrc(url);return()=>URL.revokeObjectURL(url);},[file]);
  return <EntityIdentity image={<ResilientImage sources={src?[src]:[]} alt="" className="pt-entity-image" fallback={<Package aria-hidden="true"/>}/>} >{name}</EntityIdentity>;
}

export function CatalogImport({ db, shop, refresh, limits }: {
  db: SupabaseClient; shop: string; limits: MerchantLimits; refresh: () => Promise<void>;
}) {
  const feedbackNotify=useFeedbackNotification();
  const [filename, setFilename] = useState("");
  const [operation,setOperation]=useState<string|null>(null);
  const [backup, setBackup] = useState<Awaited<ReturnType<typeof readBackup>>>();
  const [uploaded, setUploaded] = useState(new Map<string, string>());
  const [busy, setBusy] = useState(false);
  const lock=useActionLock();
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  async function select(file?: File) {
    if (!file || busy) return;
    if(!lock.acquire())return;setBusy(true);
    setError("");
    setProgress("Verificando o arquivo…");
    setFilename(file.name);
    setBackup(undefined);
    setUploaded(new Map());
    if(operation)void cancelImportImages(db,shop,operation).catch(()=>false);
    setOperation(crypto.randomUUID());
    try {
      if(/\.csv$/i.test(file.name)){
        const {readCsvCatalog}=await import("../../lib/catalog-import/spreadsheet");
        setBackup(await readCsvCatalog(file));
      } else {
        const {readBackup}=await import("../../lib/catalog-import/archive");
        setBackup(await readBackup(file));
      }
    } catch (problem) {
      setError(userErrorMessage(problem, "Não foi possível ler o arquivo. Confira se o backup está completo e tente novamente."));
    } finally {
      lock.release();setBusy(false);
      setProgress("");
    }
  }

  async function run() {
    if (!backup || busy || !operation) return;
    if(!lock.acquire())return;setBusy(true);
    setError("");
    let importedCount=0;
    try {
      // Each SQL call is an atomic 100-product transaction. The whole ZIP may
      // contain 1000 products and is resumable if a later batch fails.
      const batches=await planCatalogImportBatches(backup.products,backup.digest);
      const { data: previous, error: lookupError } = await db.from("catalog_imports")
        .select("digest").eq("store_id", shop).in("digest",batches.map(batch=>batch.digest));
      if (lookupError) throw lookupError;
      const completed=new Set((previous??[]).map(row=>row.digest));
      const pending=batches.filter(batch=>!completed.has(batch.digest));
      if (!pending.length) {
        setProgress("Este arquivo já foi importado nesta loja.");
        setBackup(undefined);
        await cancelImportImages(db,shop,operation).catch(()=>false);
        setOperation(null);
        return;
      }
      const pendingProducts=pending.flatMap(batch=>batch.products);

      // This is only an early UI diagnostic. The database must lock the store,
      // recheck Adão's latest commercial revision and commit the batch atomically.
      // The limits received when the page loaded are NOT an entitlement cache.
      const right=await readOperationalDecision(db,shop,"catalog.import");
      if(!right.allowed||!right.limits){
        setError(commercialMessages[right.code??"COMMERCIAL_NOT_READY"]);return;
      }
      const cap=right.limits;
      const {count,error:countError}=await db.from("products").select("id",{head:true,count:"exact"}).eq("store_id",shop);
      if(countError||count===null){setError("Não foi possível conferir o número atual de produtos.");return;}
      if(count+pendingProducts.length>cap.maxProducts){
        setError(`A importação ultrapassa o limite de ${cap.maxProducts} produtos contratado.`);return;
      }
      if(pendingProducts.some(p=>countDistinctPhotos(p.photos,p.variants)>cap.maxPhotosPerProduct)){
        setError(`A importação contém produtos acima do limite de ${cap.maxPhotosPerProduct} fotos.`);return;
      }
      if(pendingProducts.some(p=>p.variants.length>200)||backup.categories.length>100){
        setError("O arquivo excede os limites técnicos de processamento.");return;
      }
      const urls = new Map(uploaded);
      const allRequired=new Set([
        ...backup.categoryPhotos.map(item=>item.photo),
        ...pendingProducts.flatMap(product=>[
          ...product.photos,
          ...product.variants.map(v=>v.photo).filter((p):p is string=>Boolean(p)),
        ]),
      ]);
      let uploadedRequired=[...allRequired].filter(path=>urls.has(path)).length;
      const categoryPhotos=backup.categoryPhotos.map(item=>item.photo);
      for(const [index,batch] of pending.entries()){
        // Promote only the photos referenced by THIS batch, then commit it.
        // Completed batches survive a browser/session interruption, and
        // uploaded URLs in this tab are reused on retry.
        const required=new Set([
          ...categoryPhotos,
          ...batch.products.flatMap(product=>[
            ...product.photos,
            ...product.variants.map(v=>v.photo).filter((p):p is string=>Boolean(p)),
          ]),
        ]);
        setProgress(`Preparando fotos do lote ${index+1} de ${pending.length}…`);
        await uploadMissingImportPhotos(
          backup.photos,required,urls,
          photo=>uploadImportImage(db,shop,operation,photo),
          (path)=>{
            if(allRequired.has(path))uploadedRequired++;
            setUploaded(new Map(urls));
            setProgress(`Enviando fotos: ${uploadedRequired} de ${allRequired.size} · lote ${index+1}/${pending.length}`);
          },
          4,
        );
        setProgress(`Gravando lote ${index+1} de ${pending.length}…`);
        const {data,error}=await db.rpc("commercial_import_catalog_atomic",{
          shop,backup_digest:batch.digest,category_names:backup.categories,
          category_photos:backup.categoryPhotos.map(({name,photo})=>({name,photo:urls.get(photo)})),
          products:batch.products.map(product=>({
            ...product,photos:product.photos.map(path=>urls.get(path)),
            variants:product.variants.map(variant=>({...variant,photo:urls.get(variant.photo)??null})),
          })),
        });
        if(error)throw error;
        if(data)importedCount+=batch.products.length;
        setProgress(`Lote ${index+1}/${pending.length} salvo · ${importedCount} produtos nesta tentativa.`);
      }
      setProgress(`${importedCount} produtos importados. Total deste arquivo: ${backup.products.length}.`);
      // Release the parsed ZIP from browser memory, and acknowledge the
      // import's temporary-media cancellation before showing completion.
      // Successfully promoted product photos remain in definitive R2 keys.
      setBackup(undefined);
      await cancelImportImages(db,shop,operation).catch(()=>false);
      setOperation(null);
      await refresh();
    } catch (problem) {
      setProgress("");
      const message=userErrorMessage(problem,"Não foi possível importar o backup. Confira o arquivo e tente novamente.");
      setError(importedCount>0
        ?`${importedCount} produtos foram salvos antes da interrupção. Repita o mesmo arquivo para continuar sem duplicar os lotes anteriores. ${message}`
        :message);
      // Final images are retained for safe retry; only temporary objects are
      // cancelled and asynchronously evicted under the database lease.
      void cancelImportImages(db,shop,operation).catch(()=>false);
    } finally {
      lock.release();setBusy(false);
    }
  }

  return <UiIsland><Stack>
    <PageHeader title="Importar produtos" description="Traga seu catálogo a partir de um arquivo de backup ou planilha."/>
    <WorkspaceActions><span aria-current={!backup?"step":undefined}><Badge tone={!backup?"info":"success"}>1. Selecionar arquivo</Badge></span><span aria-current={backup?"step":undefined}><Badge tone={backup?"info":"neutral"}>2. Conferir e importar</Badge></span></WorkspaceActions>
    <Card title={!backup?"Escolha um backup":"Arquivo verificado"} description={backup?filename:undefined}>
      {!backup?<><p>Importe backup ZIP/JSON ou planilha CSV UTF-8. O contrato determina os limites de produtos e fotos por produto; categorias e variações seguem limites técnicos. ZIP até 150 MB (até 1.000 produtos por arquivo); JSON até 5 MB; CSV até 2 MB.</p>
      <label className="pt-import-drop" data-dragging={dragging} data-busy={busy}
        onDragOver={event=>{event.preventDefault();if(!busy)setDragging(true);}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false);}} onDrop={event=>{event.preventDefault();setDragging(false);void select(event.dataTransfer.files[0]);}}>
        <FileArchive aria-hidden="true"/><strong>Arquivo de backup</strong><small>Arraste o arquivo ou escolha no dispositivo</small>
        <input className="ui-sr-only" type="file" aria-label="Arquivo de backup" accept=".zip,.json,.csv" disabled={busy} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";void select(file);}}/>
        <span className="ui-button" data-variant="primary"><Upload aria-hidden="true"/>Escolher arquivo</span>
      </label></>:<>
        <dl className="pt-stat-grid">{[["Produtos",backup.products.length],["Categorias",backup.categories.length],["Fotos",backup.photos.size],["Categorias com foto",backup.categoryPhotos.length]].map(([label,value])=><div key={label} className="pt-stat-tile"><dt className="pt-stat-label">{label}</dt><dd className="pt-stat-value">{value}</dd></div>)}</dl>
        <ul className="pt-workspace-list">{backup.products.slice(0,5).map((product,index)=><li key={index}><ImportProductPreview name={product.name} file={backup.photos.get(product.photos[0]||product.variants.find(v=>v.photo)?.photo||"")}/></li>)}</ul>
        <p>Categorias com o mesmo nome serão reaproveitadas. Fotos existentes serão preservadas.</p>
        <WorkspaceActions><Button disabled={busy} onClick={()=>{if(operation)void cancelImportImages(db,shop,operation).catch(()=>false);setOperation(null);setBackup(undefined);setUploaded(new Map());setError("");setProgress("");}}>Trocar arquivo</Button>
        <Button variant="primary" busy={busy} feedback={{busyLabel:"Importando…",errorLabel:"Tentar novamente",failed:!!error}} onClick={()=>void run()}><Upload aria-hidden="true"/>Importar catálogo</Button></WorkspaceActions>
      </>}
      <p className="ui-muted" role="status">{progress}</p><ActionFeedback notify={feedbackNotify} kind="error" className="ui-field-error" message={error}/>
    </Card>
  </Stack></UiIsland>;
}
