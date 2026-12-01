import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MerchantProduct } from "./types";

type Adjustment = { id: string; variant_id: string; delta: number; balance: number; reason: string; created_at: string };

export function Inventory({ db, shop, products, refresh, notify }: {
  db: SupabaseClient; shop: string; products: MerchantProduct[];
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const [history, setHistory] = useState<Adjustment[]>([]);
  const [busy, setBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const variants = products.flatMap(product => product.variants.map(variant => ({
    ...variant, title: [product.name, variant.label, variant.sku].filter(Boolean).join(" · "),
  })));

  useEffect(() => {
    let active = true;
    void db.from("stock_adjustments").select("id,variant_id,delta,balance,reason,created_at")
      .eq("store_id", shop).order("created_at", { ascending: false }).limit(30).then(({ data, error }) => {
        if (active) {
          setHistory(data ?? []);
          setHistoryError(error ? "Não foi possível carregar as movimentações." : "");
        }
      });
    return () => { active = false; };
  }, [db, shop, busy]);

  async function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const quantity = Number(values.get("quantity")) * (values.get("direction") === "out" ? -1 : 1);
    setBusy(true);
    try {
      const { error } = await db.rpc("adjust_catalog_stock", {
        shop, variation: values.get("variant"), quantity, reason: values.get("reason"),
      });
      if (error) { notify(error.message); return; }
      form.reset();
      notify("Movimentação registrada.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return <div className="vr-module vr-inventory">
    <header className="vr-module-heading"><div><h1>Estoque</h1><p>Registre entradas e saídas e acompanhe as movimentações.</p></div></header>
    <section className="card vr-module-card">
      <div className="vr-section-heading"><div><h2>Nova movimentação</h2><p>Escolha um produto, informe a quantidade e o motivo.</p></div></div>
      {variants.length ? <form onSubmit={adjust} className="vr-stock-form">
        <fieldset disabled={busy}>
          <label>Produto e variação<select name="variant" required>
            <option value="">Selecione</option>
            {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.title} ({variant.stock} em estoque)</option>)}
          </select></label>
          <div className="form-grid">
            <label>Tipo<select name="direction"><option value="in">Entrada</option><option value="out">Saída</option></select></label>
            <label>Quantidade<input name="quantity" type="number" min="1" max="2147483647" step="1" required /></label>
            <label>Motivo<input name="reason" required maxLength={160} /></label>
          </div>
          <button disabled={busy}>{busy ? "Registrando…" : "Registrar movimentação"}</button>
        </fieldset>
      </form> : <p className="vr-empty-state">Cadastre um produto para movimentar o estoque.</p>}
    </section>
    <section className="card vr-module-card">
      <div className="vr-section-heading"><div><h2>Movimentações recentes</h2><p>Histórico das alterações de estoque da loja.</p></div></div>
      {historyError ? <p role="alert">{historyError}</p> : !history.length ? <p className="vr-empty-state">Nenhuma movimentação registrada.</p> :
        <div className="merchant-table-wrap" tabIndex={0} role="region" aria-label="Movimentações recentes">
          <table className="merchant-table">
            <thead><tr>{["Produto", "Data", "Movimento", "Saldo", "Motivo"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{history.map(entry => <tr key={entry.id}>
              <th scope="row">{variants.find(variant => variant.id === entry.variant_id)?.title ?? "Variação removida"}</th>
              <td>{new Date(entry.created_at).toLocaleString("pt-BR")}</td>
              <td>{entry.delta > 0 ? "+" : ""}{entry.delta}</td><td>{entry.balance}</td><td>{entry.reason}</td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>
  </div>;
}
