import {ActionButton,useActionLock} from "../../ui/vitrina/primitives";
import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import { useMemo, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, Pencil, Trash2, Tags } from "lucide-react";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import "../../ui/vitrina/workspace-list.css";
import type { Category, MerchantProduct } from "./types";
import { ProductThumbnail } from "../../ui/vitrina/product-thumbnail";
import { productPhotoSources } from "../../lib/product-photo";

export function Categories({ db, shop, categories, products, productCountsReady, removeCategory, refresh, notify }: {
  db: SupabaseClient; shop: string; categories: Category[]; products: (Pick<MerchantProduct,"category_id"|"photos"> & { variants: Pick<MerchantProduct["variants"][number],"photo">[] })[]; productCountsReady: boolean;
  removeCategory:(id:string)=>void; refresh: () => Promise<boolean>; notify: (message: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [action, setAction] = useState<{ type: "new" } | { type: "edit" | "delete"; category: Category }>();
  const [busy, setBusy] = useState(false);
  const lock=useActionLock();
  const [error, setError] = useState("");
  const filtered = categories.filter(item => item.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
  const name = action && "category" in action ? action.category.name : "";
  const covers=useMemo(()=>{
    const photos=new Map<string,string[]>();
    for (const category of categories) if (category.photo) photos.set(category.id, [category.photo]);
    for (const product of products) {
      if (!product.category_id) continue;
      const sources = photos.get(product.category_id) ?? [];
      if (sources.length >= 4) continue;
      const candidates = [...new Set([...sources, ...productPhotoSources(product)])].slice(0, 4);
      if (candidates.length) photos.set(product.category_id, candidates);
    }
    return photos;
  },[categories,products]);
  const counts=useMemo(()=>{
    const amounts=new Map<string,number>();
    for(const product of products)if(product.category_id)amounts.set(product.category_id,(amounts.get(product.category_id)??0)+1);
    return amounts;
  },[products]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy) return;
    const newName = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (action.type !== "delete" && !newName) { setError("Informe o nome da categoria."); return; }
    if(!lock.acquire())return;
    setBusy(true);
    setError("");
    try {
      // This one store-locked SQL writer performs the current Adão entitlement
      // check and the category mutation in the SAME transaction.
      // Deleting is permitted even after a legitimate capacity downgrade.
      const {error}=await db.rpc("commercial_category_mutation",{
        shop,mutation:action.type,
        category_id:action.type==="new"?null:action.category.id,
        category_name:action.type==="delete"?null:newName,
      });
      if (error) {
        setError(error.code === "23503" ? "Remova os vínculos dos produtos antes de excluir." :
          error.message?.startsWith("COMMERCIAL_CATEGORY_RIGHT_DENIED")?
          "O contrato da loja não permite aumentar ou editar categorias neste momento.":
          "Não foi possível salvar a alteração.");
        return;
      }
      if(action.type==="delete")removeCategory(action.category.id);
      setAction(undefined);
      notify(action.type === "delete" ? "Categoria excluída." : "Categoria salva.");
      await refresh();
    } catch { setError("Não foi possível salvar a alteração. Tente novamente."); } finally { lock.release();setBusy(false); }
  }

  return <section className="vt-management vt-categories" aria-label="Gerenciar categorias">
    <header className="vt-management-heading"><div><h2>Gerenciar categorias</h2><p>Encontre e organize os produtos de cada categoria.</p></div><button type="button" className="vt-management-primary" onClick={() => { setError(""); setAction({ type: "new" }); }}>Nova categoria</button></header>
    <div className="vt-list">
      <div className="vt-toolbar"><label>Buscar categorias<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
      {filtered.length ? <div className="vt-scroll"><table>
        <thead><tr><th scope="col">Categoria</th><th scope="col">Produtos</th><th scope="col" data-table-actions>Ações</th></tr></thead>
        <tbody>{filtered.map(category => <tr key={category.id}>
          <th scope="row"><span className="vt-entity"><ProductThumbnail sources={covers.get(category.id)} size={48} kind="category"/><span className="vt-entity-copy"><strong>{category.name}</strong><small>{category.photo?"Foto da categoria":covers.has(category.id)?"Foto de produto relacionado":"Sem imagem disponível"}</small></span></span></th><td>{productCountsReady ? counts.get(category.id) ?? 0 : <span aria-label="Contagem indisponível">—</span>}</td>
          <td data-table-actions><Menu.Root>
            <Menu.Trigger className="vt-secondary vt-entity-action" aria-label={`Gerenciar ${category.name}`}><Ellipsis size={17} aria-hidden="true" /><span>Gerenciar</span></Menu.Trigger>
            <Menu.Portal><Menu.Content className="products-menu" data-admin-appearance="tailadmin" sideOffset={6} align="end">
              <Menu.Item onSelect={() => { setError(""); setAction({type:"edit",category}); }}><Pencil size={15} aria-hidden="true"/> Editar</Menu.Item>
              <Menu.Item className="vt-menu-danger" onSelect={() => { setError(""); setAction({type:"delete",category}); }}><Trash2 size={15} aria-hidden="true"/> Excluir</Menu.Item>
            </Menu.Content></Menu.Portal>
          </Menu.Root></td>
        </tr>)}</tbody>
      </table></div> : <div className="products-empty"><Tags size={22} aria-hidden="true"/><p>{search.trim() ? "Nenhuma categoria corresponde à busca." : "Crie uma categoria para organizar os produtos da loja."}</p></div>}
    </div>
    {action && <WorkspaceDrawer description={action.type === "delete" ? "Revise a categoria antes de excluir." : "Organize os produtos da loja por categoria."} title={action.type === "new" ? "Nova categoria" : action.type === "edit" ? "Editar categoria" : "Excluir categoria"} busy={busy} onClose={() => setAction(undefined)}>
      <form onSubmit={submit}>
        {action.type === "delete" ? <p>Excluir a categoria <strong>{name}</strong>?</p> : <label>Nome<input name="name" required maxLength={100} defaultValue={name} /></label>}
        <ActionFeedback kind="error" message={error}/>
        <footer><button className="vt-secondary" type="button" disabled={busy} onClick={() => setAction(undefined)}>Cancelar</button>
          <ActionButton type="submit" variant={action.type==="delete"?"danger":"primary"} busy={busy} feedback={{busyLabel:action.type==="delete"?"Excluindo…":"Salvando…"}}>{action.type === "delete" ? "Excluir" : "Salvar categoria"}</ActionButton>
        </footer>
      </form>
    </WorkspaceDrawer>}
  </section>;
}
