import { useState } from "react";
import { Copy, Eye, EyeOff, Image, Pencil, Plus, Search } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import { ProductForm } from "./product-form";
import type { Category, MerchantProduct } from "./types";

export function Products({ db, shop, products, categories, refresh, notify, startNew, onCloseNew, onboarding }: {
  db: SupabaseClient; shop: string; products: MerchantProduct[]; categories: Category[];
  onboarding?: boolean; startNew?: boolean; onCloseNew?: () => void;
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const [editor, setEditor] = useState<{ product?: MerchantProduct; copy?: boolean } | undefined>(startNew ? {} : undefined);
  function closeEditor() {
    setEditor(undefined);
    if (startNew) onCloseNew?.();
  }
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [visibility, setVisibility] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("name");
  const needle = query.trim().toLocaleLowerCase("pt-BR");
  const filtered = products.filter(product =>
    [product.name, product.sku, product.barcode, ...product.variants.map(variant => variant.sku)]
      .some(value => value?.toLocaleLowerCase("pt-BR").includes(needle)) &&
    (!category || product.category_id === category) &&
    (!visibility || product.visible === (visibility === "visible")),
  ).sort((a, b) => sort === "price" ? a.price_cents - b.price_cents : a.name.localeCompare(b.name, "pt-BR"));

  const pageCount = Math.max(1, Math.ceil(filtered.length / 8));
  const currentPage = Math.min(page, pageCount);
  const pageProducts = filtered.slice((currentPage - 1) * 8, currentPage * 8);

  const allSelected = pageProducts.length > 0 && pageProducts.every(item => selection.includes(item.id));
  const selected = products.filter(item => selection.includes(item.id));
  async function updateSelected(visible: boolean) {
    if (!selected.length) return;
    const { error } = await db.from("products").update({ visible }).eq("store_id", shop).in("id", selected.map(item => item.id));
    notify(error?.message ?? "Visibilidade atualizada.");
    if (!error) { setSelection([]); await refresh(); }
  }

  async function toggle(product: MerchantProduct) {
    const { error } = await db.from("products").update({ visible: !product.visible }).eq("id", product.id).eq("store_id", shop);
    notify(error?.message ?? (product.visible ? "Produto ocultado." : "Produto visível."));
    if (!error) await refresh();
  }

  if (editor) return <ProductForm onboarding={onboarding} key={editor.copy ? "copy" : editor.product?.id ?? "new"} db={db} shop={shop} categories={categories}
    product={editor.product} copying={editor.copy} close={closeEditor}
    onSaved={async () => { closeEditor(); notify("Produto salvo."); await refresh(); }} />;

  const Title = onboarding ? "h2" : "h1";
  return <section className="merchant-products">
    <header className="merchant-heading">
      <div><Title className="product-list-title">Produtos</Title><p>Seu catálogo, do seu jeito.</p></div>
      <button type="button" className="kat-action" onClick={() => setEditor({})}><Plus aria-hidden="true" /> Novo produto</button>
    </header>
    <div className="product-status-tabs" aria-label="Status dos produtos">
      {([["", "Todos", products.length], ["visible", "Ativos", products.filter(item => item.visible).length],
        ["hidden", "Ocultos", products.filter(item => !item.visible).length]] as const).map(([value, label, count]) =>
        <button key={value} type="button" aria-pressed={visibility === value}
          onClick={() => { setVisibility(value); setPage(1); }}>{label} <span>{count}</span></button>)}
    </div>
    <div className="product-table-panel">
    <div className="merchant-filters">
      <label>Buscar produto <span className="merchant-search"><Search aria-hidden="true" /><input type="search" value={query}
        placeholder="Nome, SKU ou código de barras…" onChange={event => { setQuery(event.target.value); setPage(1); }} /></span></label>
      <label>Categoria <select value={category} onChange={event => { setCategory(event.target.value); setPage(1); }}>
        <option value="">Todas as categorias</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Status <select value={visibility} onChange={event => { setVisibility(event.target.value); setPage(1); }}>
        <option value="">Todos os status</option><option value="visible">Ativo</option><option value="hidden">Oculto</option>
      </select></label>
      <label>Ordem <select value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}>
        <option value="name">Nome</option><option value="price">Menor preço</option>
      </select></label>
    </div>
    {selected.length > 0 && <div className="row product-bulk">
      <span>{selected.length} selecionados</span>
      <button type="button" className="kat-outline" onClick={() => void updateSelected(true)}>Exibir</button>
      <button type="button" className="kat-outline" onClick={() => void updateSelected(false)}>Ocultar</button>
      <button type="button" className="kat-outline" onClick={() => setSelection([])}>Limpar</button>
    </div>}
    {!filtered.length ? <p>{products.length ? "Nenhum produto encontrado." : "Cadastre o primeiro produto da loja."}</p> :
      <div className="merchant-table-wrap" tabIndex={0} role="region" aria-label="Lista de produtos">
        <table className="merchant-table">
          <thead><tr><th className="product-select" scope="col"><input type="checkbox" aria-label="Selecionar produtos desta página" checked={allSelected}
            onChange={() => setSelection(current => allSelected ? current.filter(id => !pageProducts.some(item => item.id === id)) :
              [...new Set([...current, ...pageProducts.map(item => item.id)])])} /></th>{["Produto / SKU", "Categoria", "Preço normal", "Promocional", "Estoque", "Status", "Ações"].map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
          <tbody>{pageProducts.map(product => <tr key={product.id}>
            <td className="product-select"><input type="checkbox" aria-label={`Selecionar ${product.name}`} checked={selection.includes(product.id)}
              onChange={event => { const checked = event.target.checked; setSelection(current => checked ? [...current, product.id] : current.filter(id => id !== product.id)); }} /></td>
            <th scope="row"><span className="merchant-product-name">
              {product.photos[0] ? <img src={product.photos[0]} alt="" width={40} height={40} loading="lazy" /> : <Image aria-hidden="true" />}
              <span>{product.name}{(product.sku || product.variants.length > 1) && <small className="merchant-sku">{[product.sku, product.variants.length > 1 ? `${product.variants.length} variações` : ""].filter(Boolean).join(" · ")}</small>}</span>
            </span></th>
            <td data-field="category">{categories.find(item => item.id === product.category_id)?.name ?? "—"}</td>
            <td>{money(product.price_cents)}</td>
            <td className="product-promo">{product.sale_price_cents != null ? money(product.sale_price_cents) : "—"}</td>
            <td>{product.variants.reduce((total, variant) => total + variant.stock, 0)} un.</td>
            <td><span className="merchant-status" data-visible={product.visible}>{product.visible ? "Ativo" : "Oculto"}</span></td>
            <td className="product-row-actions">
              <button className="merchant-icon" type="button" onClick={() => setEditor({ product })} aria-label={`Editar ${product.name}`}><Pencil aria-hidden="true" /><span>Editar</span></button>
              <button className="merchant-icon" type="button" onClick={() => setEditor({ product, copy: true })} aria-label={`Duplicar ${product.name}`}><Copy aria-hidden="true" /><span>Duplicar</span></button>
              <button className="merchant-icon" type="button" onClick={() => void toggle(product)} aria-label={`${product.visible ? "Ocultar" : "Exibir"} ${product.name}`}>
                {product.visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}<span>{product.visible ? "Ocultar" : "Exibir"}</span>
              </button>
            </td>
          </tr>)}</tbody>
        </table>
      </div>}
    {filtered.length > 0 && <nav className="row product-list-pagination" aria-label="Paginação de produtos">
      <small>{(currentPage - 1) * 8 + 1}–{Math.min(currentPage * 8, filtered.length)} de {filtered.length} produtos</small>
      <button className="kat-outline" type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button>
      <span className="product-page-size">8 por página</span>
      <span className="product-page-mobile">{currentPage} / {pageCount}</span>
      <div className="product-page-buttons">
        {[...new Set([1, Math.max(1, currentPage - 1), currentPage, Math.min(pageCount, currentPage + 1), Math.min(3, pageCount), pageCount])].sort((a, b) => a - b).map((number, index, pages) =>
          <span key={number}>{index > 0 && number - pages[index - 1] > 1 && <span className="product-page-gap">…</span>}
            <button className="kat-outline" type="button" aria-label={`Página ${number}`} aria-current={number === currentPage ? "page" : undefined} onClick={() => setPage(number)}>{number}</button></span>)}
      </div>
      <button className="kat-outline" type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Próxima</button>
    </nav>}
    </div>
  </section>;
}
