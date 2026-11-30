import { Plus, Trash2 } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category } from "./types";

export function Categories({ db, shop, categories, refresh, notify }: {
  db: SupabaseClient; shop: string; categories: Category[]; refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  return <section className="card">
    <h2>Gerenciar categorias</h2>
    <form className="row form-actions" onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const name = String(new FormData(form).get("name")).trim();
      const { error } = await db.from("categories").insert({ store_id: shop, name });
      if (error) return notify(error.message);
      form.reset();
      notify("Categoria adicionada.");
      await refresh();
    }}>
      <label>Nova categoria <input name="name" required maxLength={100} /></label>
      <button className="kat-action"><Plus aria-hidden="true" /> Adicionar</button>
    </form>
    <div className="merchant-categories">
      {categories.map(category => <form className="row form-actions" key={category.id} onSubmit={async event => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name")).trim();
        const { error } = await db.from("categories").update({ name }).eq("store_id", shop).eq("id", category.id);
        notify(error?.message ?? "Categoria atualizada.");
        if (!error) await refresh();
      }}>
        <label>Nome <input name="name" required maxLength={100} defaultValue={category.name} /></label>
        <button>Renomear</button>
        <button className="merchant-icon" type="button" aria-label={`Excluir ${category.name}`} onClick={async () => {
          if (!window.confirm(`Excluir a categoria ${category.name}?`)) return;
          const { error } = await db.from("categories").delete().eq("store_id", shop).eq("id", category.id);
          notify(error?.code === "23503" ? "Remova o vínculo dos produtos antes de excluir a categoria." : error?.message ?? "Categoria excluída.");
          if (!error) await refresh();
        }}><Trash2 aria-hidden="true" /></button>
      </form>)}
    </div>
  </section>;
}
