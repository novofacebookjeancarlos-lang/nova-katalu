import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import {readOperationalDecision} from "../../features/commerce/operational-authority";
import {commercialMessages} from "../../features/commerce/operation-contract";
import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, Pencil, Trash2, Tags } from "lucide-react";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import "../../ui/vitrina/workspace-list.css";
import type { Category, MerchantProduct } from "./types";

export function Categories({ db, shop, categories, products, refresh, notify }: {
  db: SupabaseClient; shop: string; categories: Category[]; products: MerchantProduct[];
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [action, setAction] = useState<{ type: "new" } | { type: "edit" | "delete"; category: Category }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const filtered = categories.filter(item => item.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
  const name = action && "category" in action ? action.category.name : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy) return;
    const newName = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (action.type !== "delete" && !newName) { setError("Informe o nome da categoria."); return; }
    setBusy(true);
    setError("");
    try {
      const right=await readOperationalDecision(db,shop,"catalog.category.write");
      if(!right.allowed||!right.limits){setError(commercialMessages[right.code??"COMMERCIAL_NOT_READY"]);return;}
      if(action.type==="new" && right.limits.maxCategories!=null && categories.length>=right.limits.maxCategories){
        setError(commercialMessages.COMMERCIAL_LIMIT_REACHED);return;
      }
      const table = db.from("categories");
      const { error } = action.type === "new" ? await table.insert({ store_id: shop, name: newName })
        : action.type === "edit" ? await table.update({ name: newName }).eq("store_id", shop).eq("id", action.category.id)
        : await table.delete().eq("store_id", shop).eq("id", action.category.id);
      if (error) {
        setError(error.code === "23503" ? "Remova os vínculos dos produtos antes de excluir." : "Não foi possível salvar a alteração.");
        return;
      }
      setAction(undefined);
      notify(action.type === "delete" ? "Categoria excluída." : "Categoria salva.");
      await refresh();
    } finally { setBusy(false); }
  }

  return <section className="vt-management" aria-label="Gerenciar categorias">
    <header><h2>Gerenciar categorias</h2><button type="button" onClick={() => { setError(""); setAction({ type: "new" }); }}>Nova categoria</button></header>
    <div className="vt-list">
      <div className="vt-toolbar"><label>Buscar categorias<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
      {filtered.length ? <div className="vt-scroll"><table>
        <thead><tr><th scope="col">Categoria</th><th scope="col">Produtos</th><th scope="col">Ações</th></tr></thead>
        <tbody>{filtered.map(category => <tr key={category.id}>
          <th scope="row">{category.name}</th><td>{products.filter(product => product.category_id === category.id).length}</td>
          <td><Menu.Root>
            <Menu.Trigger className="vt-secondary" aria-label={`Ações de ${category.name}`}><Ellipsis size={18} aria-hidden="true" /></Menu.Trigger>
            <Menu.Portal><Menu.Content className="products-menu" sideOffset={6} align="end">
              <Menu.Item onSelect={() => { setError(""); setAction({type:"edit",category}); }}><Pencil size={15} aria-hidden="true"/> Editar</Menu.Item>
              <Menu.Item onSelect={() => { setError(""); setAction({type:"delete",category}); }}><Trash2 size={15} aria-hidden="true"/> Excluir</Menu.Item>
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
          <button className={action.type === "delete" ? "vt-danger" : undefined} disabled={busy}>{action.type === "delete" ? "Excluir" : "Salvar categoria"}</button>
        </footer>
      </form>
    </WorkspaceDrawer>}
  </section>;
}
