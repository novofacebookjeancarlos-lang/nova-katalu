import { Plus, Trash2 } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category } from "./types";

export function Categories({ db, shop, categories, refresh, notify }: {
  db: SupabaseClient; shop: string; categories: Category[]; refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  return <div className="vr-module vr-categories">
    <header className="vr-module-heading"><div><h1>Categorias</h1><p>Organize os grupos de produtos exibidos na vitrine.</p></div></header>
    <section className="card vr-module-card">
      <h2>Nova categoria</h2>
      <p className="vr-module-subtitle">Crie categorias para facilitar a navegação dos clientes.</p>
      <form className="row form-actions vr-category-create" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = String(new FormData(form).get("name")).trim();
        const { error } = await db.from("categories").insert({ store_id: shop, name });
        if (error) return notify(error.message);
        form.reset();
        notify("Categoria adicionada.");
        await refresh();
      }}>
        <label>Nome da categoria<input name="name" required maxLength={100} placeholder="Ex.: Acessórios" /></label>
        <button className="kat-action"><Plus aria-hidden="true" /> Adicionar categoria</button>
      </form>
    </section>
    <section className="card vr-module-card">
      <div className="vr-section-heading"><div><h2>Categorias cadastradas</h2><p>Edite o nome ou remova uma categoria.</p></div><span>{categories.length} categorias</span></div>
      {categories.length ? <div className="vr-category-list">
        {categories.map(category => <form className="row form-actions vr-category-row" key={category.id} onSubmit={async event => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name")).trim();
          const { error } = await db.from("categories").update({ name }).eq("store_id", shop).eq("id", category.id);
          notify(error?.message ?? "Categoria atualizada.");
          if (!error) await refresh();
        }}>
          <label>Nome<input name="name" required maxLength={100} defaultValue={category.name} /></label>
          <button className="vr-quiet-button">Salvar nome</button>
          <button className="merchant-icon vr-danger-button" type="button" aria-label={`Excluir ${category.name}`} onClick={async () => {
            if (!window.confirm(`Excluir a categoria ${category.name}?`)) return;
            const { error } = await db.from("categories").delete().eq("store_id", shop).eq("id", category.id);
            notify(error?.code === "23503" ? "Remova o vínculo dos produtos antes de excluir a categoria." : error?.message ?? "Categoria excluída.");
            if (!error) await refresh();
          }}><Trash2 aria-hidden="true" /></button>
        </form>)}
      </div> : <p className="vr-empty-state">Nenhuma categoria cadastrada.</p>}
    </section>
  </div>;
}
