import { useState } from "react";
import { Copy, Image, Pencil, Plus, Search } from "lucide-react";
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
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("name");
  const needle = query.trim().toLocaleLowerCase("pt-BR");
  const filtered = products.filter(product =>
    [product.name, product.sku, product.barcode, ...product.variants.map(variant => variant.sku)]
      .some(value => value?.toLocaleLowerCase("pt-BR").includes(needle)) &&
    (!category || product.category_id === category) &&
    (!visibility || product.visible === (visibility === "visible")),
  ).sort((a, b) => sort === "price" ? a.price_cents - b.price_cents : a.name.localeCompare(b.name, "pt-BR"));

  const pageCount = Math.max(1, Math.ceil(filtered.length / 20));
  const currentPage = Math.min(page, pageCount);
  const pageProducts = filtered.slice((currentPage - 1) * 20, currentPage * 20);

  async function toggle(product: MerchantProduct) {
    const { error } = await db.from("products").update({ visible: !product.visible }).eq("id", product.id).eq("store_id", shop);
    notify(error?.message ?? (product.visible ? "Produto ocultado." : "Produto visível."));
    if (!error) await refresh();
  }

  if (editor) return <ProductForm onboarding={onboarding} key={editor.copy ? "copy" : editor.product?.id ?? "new"} db={db} shop={shop} categories={categories}
    product={editor.product} copying={editor.copy} close={closeEditor}
    onSaved={async () => { closeEditor(); notify("Produto salvo."); await refresh(); }} />;

  const Title = onboarding ? "h2" : "h1";
  return <section className="card merchant-products">
    <header className="merchant-heading">
      <div><Title className="product-list-title">Produtos</Title><p>{products.length} {products.length === 1 ? "produto cadastrado" : "produtos cadastrados"}</p></div>
      <button type="button" className="kat-action" onClick={() => setEditor({})}><Plus aria-hidden="true" /> Novo produto</button>
    </header>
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
    {!filtered.length ? <p>{products.length ? "Nenhum produto encontrado." : "Cadastre o primeiro produto da loja."}</p> :
      <div className="merchant-table-wrap" tabIndex={0} role="region" aria-label="Lista de produtos">
        <table className="merchant-table">
          <thead><tr>{["Produto", "Categoria", "Preço", "Estoque", "Status", "Ações"].map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
          <tbody>{pageProducts.map(product => <tr key={product.id}>
            <th scope="row"><span className="merchant-product-name">
              {product.photos[0] ? <img src={product.photos[0]} alt="" width={40} height={40} loading="lazy" /> : <Image aria-hidden="true" />}
              <span>{product.name}{product.sku && <small className="merchant-sku">{product.sku}</small>}</span>
            </span></th>
            <td>{categories.find(item => item.id === product.category_id)?.name ?? "—"}</td>
            <td>{money(product.price_cents)}</td>
            <td>{product.variants.reduce((total, variant) => total + variant.stock, 0)}</td>
            <td><button className="merchant-status" data-visible={product.visible} type="button" onClick={() => void toggle(product)}
              aria-label={`${product.visible ? "Ocultar" : "Exibir"} ${product.name}`}>{product.visible ? "Ativo" : "Oculto"}</button></td>
            <td><button className="merchant-icon" type="button" onClick={() => setEditor({ product })} aria-label={`Editar ${product.name}`}><Pencil aria-hidden="true" /></button>
              <button className="merchant-icon" type="button" onClick={() => setEditor({ product, copy: true })}
                aria-label={`Duplicar ${product.name}`}><Copy aria-hidden="true" /></button></td>
          </tr>)}</tbody>
        </table>
      </div>}
    {pageCount > 1 && <nav className="row product-list-pagination" aria-label="Paginação de produtos">
      <button className="kat-outline" type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Anterior</button>
      <span>Página {currentPage} de {pageCount}</span>
      <button className="kat-outline" type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Próxima</button>
    </nav>}
  </section>;
}
