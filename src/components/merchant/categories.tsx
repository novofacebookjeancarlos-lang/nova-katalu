import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Dialog } from "../../ui/vitrina/dialog";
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
          <td><div className="vt-actions">
            <button className="vt-secondary" type="button" aria-label={`Editar ${category.name}`} onClick={() => { setError(""); setAction({ type: "edit", category }); }}>Editar</button>
            <button className="vt-secondary" type="button" aria-label={`Excluir ${category.name}`} onClick={() => { setError(""); setAction({ type: "delete", category }); }}>Excluir</button>
          </div></td>
        </tr>)}</tbody>
      </table></div> : <p>{search.trim() ? "Nenhuma categoria corresponde à busca." : "Crie uma categoria para organizar os produtos da loja."}</p>}
    </div>
    {action && <Dialog title={action.type === "new" ? "Nova categoria" : action.type === "edit" ? "Editar categoria" : "Excluir categoria"} busy={busy} onClose={() => setAction(undefined)}>
      <form onSubmit={submit}>
        {action.type === "delete" ? <p>Excluir a categoria <strong>{name}</strong>?</p> : <label>Nome<input name="name" required maxLength={100} defaultValue={name} /></label>}
        {error && <p role="alert">{error}</p>}
        <footer><button className="vt-secondary" type="button" disabled={busy} onClick={() => setAction(undefined)}>Cancelar</button>
          <button className={action.type === "delete" ? "vt-danger" : undefined} disabled={busy}>{action.type === "delete" ? "Excluir" : "Salvar categoria"}</button>
        </footer>
      </form>
    </Dialog>}
  </section>;
}
