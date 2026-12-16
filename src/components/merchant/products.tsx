import { UiIsland, Button, Card, Badge, Choice, DataList, Field, Input, Select, PageHeader, Skeleton, State, Dialog, Stack } from "../../ui";
import { EntityIdentity, WorkspaceActions, ActionMenu } from "../../ui/patterns/layout";
import { ResilientImage } from "../../features/storefront/shared/resilient-image";
import { useActionNotification } from "../../ui/vitrina/action-feedback";
import {useActionLock} from "../../ui/vitrina/primitives";
import type { MerchantLimits } from "../../features/platform-subscription/merchant-limits";
import { productPhotoSources } from "../../lib/product-photo";
import { userErrorMessage } from "../../lib/user-errors";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Copy, Eye, EyeOff, Image, Pencil, Plus } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import { ProductForm } from "./product-form";
import { BulkProductEditor } from "./bulk-product-editor";
import type { Category, MerchantProduct } from "./types";
import { merchantProductColumns } from "./load-products";
import { merchantProductPageSize, readSelectedProducts, selectMatchingProducts, type ProductListRow } from "./product-list-read";
import { useProductPage } from "./use-product-page";

export function Products({ db, shop, categories, refresh, notify, startNew, onCloseNew, onboarding, limits, editorReady }: {
  db: SupabaseClient; shop: string; categories: Category[]; limits?: MerchantLimits; editorReady: boolean;
  onboarding?: boolean; startNew?: boolean; onCloseNew?: () => void;
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const toast=useActionNotification();
  const mutationLock=useActionLock();
  const [editor, setEditor] = useState<{ product?: MerchantProduct; copy?: boolean } | undefined>(startNew ? {} : undefined);
  function closeEditor() {
    setEditor(undefined);
    if (startNew) onCloseNew?.();
  }
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [visibility, setVisibility] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [bulkEditor,setBulkEditor]=useState<Awaited<ReturnType<typeof readSelectedProducts>>>();
  const [bulkDeleteOnly,setBulkDeleteOnly]=useState(false);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("name");
  const [saving, setSaving] = useState(false);
  const [pending,setPending]=useState<ProductListRow>();
  const filters = useMemo(() => ({ query, category, visibility, sort }), [query, category, visibility, sort]);
  const { state, loading, failed, reload } = useProductPage(db, shop, filters, page, !editor);
  const pageProducts = state?.rows ?? [];
  const currentPage = page;
  useEffect(() => {
    if (state && !loading && !failed && !state.rows.length && page > 1) setPage(page - 1);
  }, [state, loading, failed, page]);
  async function refreshList() {
    reload();
    await refresh();
  }
  async function openProduct(product: ProductListRow, copy = false) {
    if (saving) return;
    setSaving(true);
    try {
      const { data, error } = await db.from("products").select(merchantProductColumns)
        .eq("store_id", shop).eq("id", product.id).is("archived_at", null).single();
      if (error || !data) throw error ?? Error("Produto indisponível.");
      setEditor({ product: data as unknown as MerchantProduct, copy });
    } catch {
      toast("error", "Não foi possível abrir o produto. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }
  async function prepareBulk(selectAll: boolean, deleteOnly=false) {
    if (saving) return;
    setSaving(true);
    try {
      if (selectAll) setSelection(await selectMatchingProducts(db, shop, filters));
      else {setBulkDeleteOnly(deleteOnly||visibility==="archived");setBulkEditor(await readSelectedProducts(db,shop,selection,visibility==="archived"));}
    } catch {
      toast("error", "Não foi possível confirmar os produtos selecionados. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }
  async function changeArchive(product:ProductListRow){
    if(saving||!mutationLock.acquire())return;
    setSaving(true);
    try{
      const archive=!product.archived_at;
      const {error}=await db.rpc("merchant_archive_product",{shop,item:product.id,archive});
      if(error)throw error;
      setPending(undefined);
      setSelection([]);
      await refreshList();
      notify(archive?"Produto arquivado.":"Produto restaurado em Ocultos.");
    }catch{toast("error","Não foi possível confirmar a alteração. Atualize a lista e tente novamente.");}
    finally{mutationLock.release();setSaving(false);}
  }
  const allSelected = pageProducts.length > 0 && pageProducts.every(item => selection.includes(item.id));
  async function updateVisibility(ids: string[], visible: boolean, bulk = false) {
    if (!ids.length || saving || !mutationLock.acquire()) return;
    setSaving(true);
    try {
      const {data:{session}}=await db.auth.getSession();
      if(!session){toast("error","Entre novamente na conta para alterar a visibilidade.");return;}
      // Sole tenant-locked publication writer. Hiding is allowed even after
      // a commercial downgrade; showing consumes Adão's current policy.
      const {error}=await db.rpc("commercial_set_product_visibility",{
        shop,actor:session.user.id,product_ids:ids,make_visible:visible,
      });
      if (error) { toast("error",userErrorMessage(error, "Não foi possível atualizar a visibilidade. Atualize a lista e tente novamente.")); return; }
      if (bulk) setSelection([]);
      notify(bulk ? "Visibilidade atualizada." : visible ? "Produto visível." : "Produto ocultado.");
      await refreshList();
    } catch {
      toast("error","Não foi possível sincronizar a lista. Atualize a página para conferir a visibilidade.");
    } finally {
      mutationLock.release();setSaving(false);
    }
  }

  const full=!!limits && limits.maxProducts!==null && limits.productCount>=limits.maxProducts;
  if (editor && limits) return <ProductForm photoLimit={limits.maxPhotos} onboarding={onboarding} key={editor.copy ? "copy" : editor.product?.id ?? "new"} db={db} shop={shop} categories={categories}
    product={editor.product} copying={editor.copy} close={closeEditor}
    onSaved={async () => { closeEditor(); notify("Produto salvo."); await refreshList(); }} />;

  return <>
    <UiIsland><Stack>
      <PageHeader title="Produtos" description={limits?limits.productCount+(limits.maxProducts!==null?" / "+limits.maxProducts:"")+" produtos cadastrados · "+limits.maxPhotos+" fotos por produto":"Gerencie os produtos da sua loja."}
       action={editorReady&&<Link to="/painel" search={{secao:"produtos",novo:true}} className="ui-button" data-variant="primary"><Plus aria-hidden="true"/>Novo produto</Link>}/>
      {full&&<p role="status" className="ui-muted">Limite de produtos atingido. Fale com o parceiro responsável.</p>}
      <Card>
        <div className="pt-workspace-actions" role="group" aria-label="Visibilidade dos produtos">{[["","Todos"],["visible","Ativos"],["hidden","Ocultos"],["archived","Arquivados"]].map(([id,label])=><Button key={id} variant={visibility===id?"primary":"secondary"} aria-pressed={visibility===id} onClick={()=>{setSelection([]);setVisibility(id);setPage(1);}}>{label}</Button>)}</div>
        <div className="pt-workspace-filters">
          <Field label="Buscar produto"><Input type="search" value={query} placeholder="Nome, SKU ou código de barras…" onChange={event=>{setQuery(event.target.value);setSelection([]);setPage(1);}}/></Field>
          <Field label="Categoria"><Select value={category} onChange={event=>{setCategory(event.target.value);setSelection([]);setPage(1);}}><option value="">Todas as categorias</option>{categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Ordem"><Select value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="name">Nome</option><option value="price">Menor preço</option></Select></Field>
        </div>
        {!loading&&!failed&&pageProducts.length>0&&<WorkspaceActions><Choice label="Selecionar produtos desta página" checked={allSelected} disabled={saving} onChange={()=>setSelection(current=>allSelected?current.filter(id=>!pageProducts.some(item=>item.id===id)):[...new Set([...current,...pageProducts.map(item=>item.id)])])}/><span className="ui-muted">{selection.length} selecionados</span><Button disabled={saving||!!bulkEditor} onClick={()=>void prepareBulk(true)}>Selecionar todos</Button>
          {selection.length>0&&<>{visibility!=="archived"&&<><Button variant="primary" disabled={saving} onClick={()=>void prepareBulk(false)}>Editar em massa</Button><Button disabled={saving||selection.length>100} onClick={()=>void updateVisibility(selection,true,true)}>Exibir</Button><Button disabled={saving||selection.length>100} onClick={()=>void updateVisibility(selection,false,true)}>Ocultar</Button></>}<Button variant="danger" disabled={saving} onClick={()=>void prepareBulk(false,true)}>Excluir em massa</Button><Button onClick={()=>setSelection([])}>Limpar</Button></>}
        </WorkspaceActions>}
        {loading?<Skeleton label="Carregando produtos"/>:failed?<State kind="error" title="Não foi possível carregar os produtos." description="Tente atualizar a lista." action={<Button onClick={reload}>Tentar novamente</Button>}/>:!pageProducts.length?<State kind="empty" title={limits?.productCount===0?"Cadastre o primeiro produto da loja.":"Nenhum produto encontrado."} description="Os produtos cadastrados aparecem nesta lista." action={limits?.productCount!==0&&<Button onClick={()=>{setQuery("");setCategory("");setVisibility("");setPage(1);}}>Limpar filtros</Button>}/>:<DataList caption="Lista de produtos" rows={pageProducts} rowKey={product=>product.id} columns={[
          {key:"selection",label:"Seleção",render:product=><Choice label={<span className="ui-sr-only">{"Selecionar "+product.name}</span>} disabled={saving} checked={selection.includes(product.id)} onChange={event=>{const checked=event.target.checked;setSelection(current=>checked?[...current,product.id]:current.filter(id=>id!==product.id));}}/>},
          {key:"product",label:"Produto / SKU",render:product=><EntityIdentity image={<ResilientImage sources={productPhotoSources(product)} alt="" loading="lazy" className="pt-entity-image" fallback={<Image aria-hidden="true"/>}/>} description={[product.sku,product.variants.length>1?product.variants.length+" variações":""].filter(Boolean).join(" · ")}>{product.name}</EntityIdentity>},
          {key:"category",label:"Categoria",render:product=>{const parent=categories.find(item=>item.id===product.category_id);return [parent?.name,parent?.subcategories?.find(item=>item.id===product.subcategory_id)?.name].filter(Boolean).join(" / ")||"—";}},
          {key:"price",label:"Preço",render:product=><span className="pt-money">{product.sale_price_cents!=null?<><strong>{money(product.sale_price_cents)}</strong><del className="ui-muted">{money(product.price_cents)}</del></>:<strong>{money(product.price_cents)}</strong>}</span>},
          {key:"stock",label:"Estoque",render:product=>product.variants.reduce((total,variant)=>total+variant.stock,0)+" un."},
          {key:"status",label:"Status",render:product=><Badge tone={product.archived_at?"neutral":product.visible?"success":"warning"}>{product.archived_at?"Arquivado":product.visible?"Ativo":"Oculto"}</Badge>},
          {key:"actions",label:"Ações",render:product=><ActionMenu label={"Ações de "+product.name}>{product.archived_at?<Button disabled={saving} onClick={()=>void changeArchive(product)}><ArchiveRestore aria-hidden="true"/>Restaurar</Button>:<><Button disabled={!editorReady||saving} onClick={()=>void openProduct(product)}><Pencil aria-hidden="true"/>Editar</Button><Button disabled={!editorReady||full||saving} onClick={()=>void openProduct(product,true)}><Copy aria-hidden="true"/>Duplicar</Button><Button disabled={saving} onClick={()=>void updateVisibility([product.id],!product.visible)}>{product.visible?<EyeOff aria-hidden="true"/>:<Eye aria-hidden="true"/>}{product.visible?"Ocultar":"Exibir"}</Button><Button disabled={saving} onClick={()=>setPending(product)}><Archive aria-hidden="true"/>Arquivar</Button></>}</ActionMenu>}
        ]}/>}
        {!loading&&!failed&&pageProducts.length>0&&<nav className="ui-pagination" aria-label="Paginação de produtos"><span className="ui-muted">{(currentPage-1)*merchantProductPageSize+1}–{(currentPage-1)*merchantProductPageSize+pageProducts.length} produtos</span><Button disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Anterior</Button><span>Página {currentPage}</span><Button disabled={!state?.hasNext} onClick={()=>setPage(currentPage+1)}>Próxima</Button></nav>}
      </Card>
      {pending&&<Dialog open title="Arquivar produto" description="Você pode restaurar o produto em Arquivados." busy={saving} onClose={()=>setPending(undefined)}><p>Arquivar <strong>{pending.name}</strong>? O produto sairá da vitrine e da lista principal. O estoque e o histórico serão preservados. Ele continuará contando no limite do plano.</p><WorkspaceActions><Button disabled={saving} onClick={()=>setPending(undefined)}>Cancelar</Button><Button variant="danger" busy={saving} onClick={()=>void changeArchive(pending)}>Arquivar produto</Button></WorkspaceActions></Dialog>}
    </Stack></UiIsland>
    {bulkEditor&&<BulkProductEditor db={db} shop={shop} products={bulkEditor} deleteOnly={bulkDeleteOnly} close={()=>setBulkEditor(undefined)} onSaved={async message=>{setBulkEditor(undefined);setSelection([]);notify(message);await refreshList();}}/>}
  </>;
}
