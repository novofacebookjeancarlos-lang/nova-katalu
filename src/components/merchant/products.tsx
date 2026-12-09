import { useActionNotification } from "../../ui/vitrina/action-feedback";
import type { MerchantLimits } from "../../features/platform-subscription/merchant-limits";
import { ProductThumbnail } from "../../ui/vitrina/product-thumbnail";
import { productPhotoSources } from "../../lib/product-photo";
import { userErrorMessage } from "../../lib/user-errors";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import "./products.css";
import "../../ui/vitrina/workspace-list.css";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import { Archive, ArchiveRestore, Copy, Eye, EyeOff, Image, Pencil, Plus, Search, Ellipsis } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import { ProductForm } from "./product-form";
import type { Category, MerchantProduct } from "./types";
import type { SalesMode } from "../../lib/catalog";
import { BulkProductEditor } from "./bulk-product-editor";

export function Products({ db, shop, products, categories, refresh, notify, startNew, onCloseNew, onboarding, loading, limits, salesMode = "catalog" }: {
  db: SupabaseClient; shop: string; products: MerchantProduct[]; categories: Category[]; limits: MerchantLimits;
  salesMode?: SalesMode; loading?: boolean; onboarding?: boolean; startNew?: boolean; onCloseNew?: () => void;
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const toast=useActionNotification();
  const [editor, setEditor] = useState<{ product?: MerchantProduct; copy?: boolean } | undefined>(startNew ? {} : undefined);
  function closeEditor() {
    setEditor(undefined);
    if (startNew) onCloseNew?.();
  }
  const [query, setQuery] = useState("");
  const [stockFilter,setStockFilter]=useState("");
  const [bulkSelection,setBulkSelection]=useState<MerchantProduct[]|null>(null);
  const [bulkInitialVisible,setBulkInitialVisible]=useState<boolean|undefined>();
  const [category, setCategory] = useState("");
  const [visibility, setVisibility] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("name");
  const [saving, setSaving] = useState(false);
  const [pending,setPending]=useState<MerchantProduct>();
  async function changeArchive(product:MerchantProduct){
    if(saving)return;
    setSaving(true);
    try{
      const archive=!product.archived_at;
      const {error}=await db.rpc("merchant_archive_product",{shop,item:product.id,archive});
      if(error)throw error;
      setPending(undefined);
      setSelection([]);
      await refresh();
      notify(archive?"Produto arquivado.":"Produto restaurado em Ocultos.");
    }catch{toast("error","Não foi possível confirmar a alteração. Atualize a lista e tente novamente.");}
    finally{setSaving(false);}
  }
  const needle = query.trim().toLocaleLowerCase("pt-BR");
  const filtered = products.filter(product =>
    [product.name, product.sku, product.barcode, ...product.variants.map(variant => variant.sku)]
      .some(value => value?.toLocaleLowerCase("pt-BR").includes(needle)) &&
    (!category || product.category_id === category) &&
    (stockFilter==="empty"?product.variants.every(v=>v.stock===0):stockFilter==="partial"?product.variants.some(v=>v.stock===0):stockFilter==="available"?product.variants.some(v=>v.stock>0):true) &&
    (visibility==="archived"?!!product.archived_at:!product.archived_at&&(!visibility || product.visible === (visibility === "visible"))),
  ).sort((a, b) => sort === "price" ? a.price_cents - b.price_cents : a.name.localeCompare(b.name, "pt-BR"));

  const pageCount = Math.max(1, Math.ceil(filtered.length / 8));
  const currentPage = Math.min(page, pageCount);
  const pageProducts = filtered.slice((currentPage - 1) * 8, currentPage * 8);

  const allSelected = pageProducts.length > 0 && pageProducts.every(item => selection.includes(item.id));
  const selected = products.filter(item => selection.includes(item.id)&&!item.archived_at);
  const allFilteredSelected=filtered.length>0&&filtered.every(item=>selection.includes(item.id));
  async function updateVisibility(ids: string[], visible: boolean, bulk = false) {
    if (!ids.length || saving) return;
    if(ids.length>100){setBulkInitialVisible(visible);setBulkSelection(products.filter(p=>ids.includes(p.id)&&!p.archived_at));return;}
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
      await refresh();
    } catch {
      toast("error","Não foi possível sincronizar a lista. Atualize a página para conferir a visibilidade.");
    } finally {
      setSaving(false);
    }
  }

  const full=limits.maxProducts!==null&&limits.productCount>=limits.maxProducts;
  if (editor) return <ProductForm photoLimit={limits.maxPhotos} onboarding={onboarding} key={editor.copy ? "copy" : editor.product?.id ?? "new"} db={db} shop={shop} categories={categories}
    product={editor.product} copying={editor.copy} close={closeEditor}
    onSaved={async () => { closeEditor(); notify("Produto salvo."); await refresh(); }} />;

  const Title = onboarding ? "h2" : "h1";
  return <section className="vt-catalog vt-product-list">
    <header className="vt-catalog-heading">
      <div><Title>Produtos</Title><p>{limits.productCount}{limits.maxProducts!==null?` / ${limits.maxProducts}`:""} produtos cadastrados · {limits.maxPhotos} fotos por produto</p></div>
      <div className="vt-actions">
        <Link to="/painel" search={{ secao: "produtos", novo: true }} className="button vt-primary"><Plus aria-hidden="true" /> Novo produto</Link>
        <button type="button" className="vt-secondary" disabled={!selected.length||saving} onClick={()=>{setBulkInitialVisible(undefined);setBulkSelection(selected);}}>Editar em massa</button>
        {full&&<Link to="/checkout" className="button vt-secondary">Aumentar limite do plano</Link>}
      </div>
    </header>
    <div className="vt-surface">
    <div className="products-status vitrina-segments" role="group" aria-label="Visibilidade dos produtos">
      <AnimatedBackground activeId={visibility}>{[["", "Todos"], ["visible", "Ativos"], ["hidden", "Ocultos"], ["archived","Arquivados"]].map(([id, label]) =>
        <button type="button" key={id} data-id={id} aria-pressed={visibility === id}
          onClick={() => { setSelection([]); setVisibility(id); setPage(1); }}>{label}</button>)}</AnimatedBackground>
    </div>
    <div className="vt-filter-strip" data-product-filters="">
      <label>Buscar produto <span className="vt-search"><Search aria-hidden="true" /><input type="search" value={query}
        placeholder="Nome, SKU ou código de barras…" onChange={event => { setQuery(event.target.value); setPage(1); setSelection([]); }} /></span></label>
      <label>Categoria <select value={category} onChange={event => { setCategory(event.target.value); setPage(1); setSelection([]); }}>
        <option value="">Todas as categorias</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Estoque <select value={stockFilter} onChange={event=>{setStockFilter(event.target.value);setPage(1);setSelection([]);}}>
        <option value="">Todos os saldos</option><option value="empty">Produtos sem estoque</option><option value="partial">Com variações zeradas</option><option value="available">Com estoque</option>
      </select></label>
      <label>Ordem <select value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}>
        <option value="name">Nome</option><option value="price">Menor preço</option>
      </select></label>
    </div>
    {visibility!=="archived" && filtered.length>0 && <div className="vt-bulk">
      <button type="button" className="vt-secondary" disabled={saving} onClick={()=>setSelection(allFilteredSelected?[]:filtered.map(item=>item.id))}>{allFilteredSelected?"Desmarcar todos":`Selecionar todos os ${filtered.length} resultados`}</button>
      {selected.length>0&&<>
      <span>{selected.length} selecionados</span>
      <button type="button" className="vt-secondary" disabled={saving} onClick={() => void updateVisibility(selected.map(item => item.id), true, true)}>Exibir</button>
      <button type="button" className="vt-secondary" disabled={saving} onClick={() => void updateVisibility(selected.map(item => item.id), false, true)}>Ocultar</button>
      <button type="button" className="vt-secondary" onClick={() => setSelection([])}>Limpar</button>
      </>}
    </div>}
    {loading ? <div className="products-skeleton" role="status" aria-label="Carregando produtos">
      {Array.from({ length: 5 }, (_, index) => <span key={index} aria-hidden="true" />)}
    </div> : !filtered.length ? <div className="products-empty">
      <Image size={25} aria-hidden="true" />
      <h3>{products.length ? "Nenhum produto encontrado." : "Cadastre o primeiro produto da loja."}</h3>
      {products.length > 0 && <button type="button" className="vt-secondary" onClick={() => {
        setQuery(""); setCategory(""); setVisibility(""); setStockFilter(""); setSelection([]); setPage(1);
      }}>Limpar filtros</button>}
    </div> :
      <div className="vt-table-scroll" tabIndex={0} role="region" aria-label="Lista de produtos">
        <table className="vt-table">
          <thead><tr><th className="vt-select-row" scope="col"><input type="checkbox" disabled={visibility==="archived"} aria-label="Selecionar produtos desta página" checked={allSelected}
            onChange={() => setSelection(current => allSelected ? current.filter(id => !pageProducts.some(item => item.id === id)) :
              [...new Set([...current, ...pageProducts.map(item => item.id)])])} /></th>{["Produto / SKU", "Categoria", "Preço", "Estoque", "Status", "Ações"].map((heading, index) => <th scope="col" key={heading} data-product-column={index}>{heading}</th>)}</tr></thead>
          <tbody>{pageProducts.map(product => <tr key={product.id}>
            <td className="vt-select-row"><input type="checkbox" disabled={!!product.archived_at} aria-label={`Selecionar ${product.name}`} checked={selection.includes(product.id)}
              onChange={event => { const checked = event.target.checked; setSelection(current => checked ? [...current, product.id] : current.filter(id => id !== product.id)); }} /></td>
            <th scope="row"><span className="vt-item-name">
              <ProductThumbnail sources={productPhotoSources(product)} alt={product.name}/>
              <span>{product.name}{(product.sku || product.variants.length > 1) && <small className="vt-item-meta">{[product.sku, product.variants.length > 1 ? `${product.variants.length} variações` : ""].filter(Boolean).join(" · ")}</small>}</span>
            </span></th>
            <td data-product-column="1">{categories.find(item => item.id === product.category_id)?.name ?? "—"}</td>
            <td className="products-price">{product.sale_price_cents != null
              ? <><strong>{money(product.sale_price_cents)}</strong><del>{money(product.price_cents)}</del></>
              : <strong>{money(product.price_cents)}</strong>}</td>
            <td data-product-column="3">{product.variants.reduce((total, variant) => total + variant.stock, 0)} un.</td>
            <td><span className="vt-stage" data-visible={product.visible}>{product.archived_at?"Arquivado":product.visible ? "Ativo" : "Oculto"}</span></td>
            <td><Menu.Root>
              <Menu.Trigger className="products-menu-trigger" aria-label={`Ações de ${product.name}`}><Ellipsis size={18} aria-hidden="true" /></Menu.Trigger>
              <Menu.Portal><Menu.Content className="products-menu" sideOffset={6} align="end" collisionPadding={10}>
                {product.archived_at?<Menu.Item disabled={saving} onSelect={()=>void changeArchive(product)}><ArchiveRestore size={15} aria-hidden="true"/> Restaurar</Menu.Item>:<>
                <Menu.Item onSelect={() => setEditor({ product })}><Pencil size={15} aria-hidden="true" /> Editar</Menu.Item>
                <Menu.Item disabled={full} onSelect={() => setEditor({ product, copy: true })}><Copy size={15} aria-hidden="true" /> Duplicar</Menu.Item>
                <Menu.Separator />
                <Menu.Item disabled={saving} onSelect={() => void updateVisibility([product.id], !product.visible)}>
                  {product.visible ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  {product.visible ? "Ocultar" : "Exibir"}
                </Menu.Item>
                <Menu.Item disabled={saving} onSelect={()=>setPending(product)}><Archive size={15} aria-hidden="true"/> Arquivar</Menu.Item>
                </>}
              </Menu.Content></Menu.Portal>
            </Menu.Root></td>
          </tr>)}</tbody>
        </table>
      </div>}
    {filtered.length > 0 && <nav className="vt-pagination" aria-label="Paginação de produtos">
      <small>{(currentPage - 1) * 8 + 1}–{Math.min(currentPage * 8, filtered.length)} de {filtered.length} produtos</small>
      <button className="vt-secondary" type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button>
      <span>{currentPage} / {pageCount}</span>
      <button className="vt-secondary" type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Próxima</button>
    </nav>}
    </div>
    {bulkSelection&&<BulkProductEditor db={db} shop={shop} products={bulkSelection} categories={categories} salesMode={salesMode} initialVisible={bulkInitialVisible} onClose={()=>setBulkSelection(null)} onSaved={async result=>{setBulkSelection(null);setSelection([]);notify(`${result.affectedProducts} produtos atualizados${result.affectedVariants? ` · ${result.affectedVariants} variações`:""}.`);try{await refresh();}catch{toast("error","Alterações salvas. Atualize a página para conferir os dados.");}}}/>}
    {pending&&<WorkspaceDrawer title="Arquivar produto" description="Você pode restaurar o produto em Arquivados." busy={saving} onClose={()=>setPending(undefined)}>
      <p>Arquivar <strong>{pending.name}</strong>? O produto sairá da vitrine e da lista principal. O estoque e o histórico serão preservados. Ele continuará contando no limite do plano.</p>
      <footer><button type="button" className="vt-secondary" disabled={saving} onClick={()=>setPending(undefined)}>Cancelar</button>
      <button type="button" disabled={saving} onClick={()=>void changeArchive(pending)}>Arquivar produto</button></footer>
    </WorkspaceDrawer>}
  </section>;
}
