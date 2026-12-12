import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import {readOperationalDecision} from "../../features/commerce/operational-authority";
import {commercialMessages} from "../../features/commerce/operation-contract";
import { ProductThumbnailLabel } from "../../ui/vitrina/product-thumbnail";
import { productPhoto } from "../../lib/product-photo";
import { userErrorMessage } from "../../lib/user-errors";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import "./products.css";
import "./catalog-operations.css";
import type { MerchantProduct } from "./types";

type Adjustment = { id: string; variant_id: string; delta: number; balance: number; reason: string; created_at: string };

export function Inventory({ db, shop, products, refresh, notify }: {
  db: SupabaseClient; shop: string; products: MerchantProduct[];
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const [history, setHistory] = useState<Adjustment[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [availability, setAvailability] = useState("all");
  const [historyError, setHistoryError] = useState("");
  const [selectedVariant, setSelectedVariant] = useState("");
  // Keep the idempotency key across a lost network response or retry of
  // identical form values, rotate it when the merchant changes the operation.
  const pendingAdjustment = useRef<{signature:string;operationId:string}|null>(null);
  const variants = products.flatMap(product => product.variants.map(variant => ({
    ...variant, thumbnail: productPhoto(product, variant), productName:product.name, variantName:variant.label, title: [product.name, variant.label, variant.sku].filter(Boolean).join(" · "),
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
    const variation=String(values.get("variant")??"");
    const reason=String(values.get("reason")??"").trim();
    if(!variation||!Number.isSafeInteger(quantity)||quantity===0||!reason){
      setError("Escolha uma variação, uma quantidade inteira e informe o motivo.");
      return;
    }
    const signature=JSON.stringify([shop,variation,quantity,reason]);
    if(pendingAdjustment.current?.signature!==signature){
      pendingAdjustment.current={signature,operationId:crypto.randomUUID()};
    }
    const operationId=pendingAdjustment.current.operationId;
    setBusy(true);
    setError("");
    try {
      const right=await readOperationalDecision(db,shop,"catalog.stock.write");
      if(!right.allowed){setError(commercialMessages[right.code??"COMMERCIAL_NOT_READY"]);return;}
      const { data:confirmed,error } = await db.rpc("adjust_catalog_stock_with_operation", {
        shop, variation, quantity, reason, operation_id:operationId,
      });
      if (error || !Number.isSafeInteger(confirmed) || confirmed<0) {
        setError(userErrorMessage(error,"Não foi possível confirmar a movimentação. Você pode tentar novamente sem duplicar a baixa."));
        return;
      }
      pendingAdjustment.current=null;
      setOpen(false);
      notify("Movimentação registrada e saldo confirmado.");
      await refresh();
    } catch {
      setError("Não foi possível registrar a movimentação.");
    } finally {
      setBusy(false);
    }
  }

  const visible = variants.filter(variant => (availability === "all" || (variant.stock > 0) === (availability === "available")) && variant.title.toLocaleLowerCase("pt-BR").includes(filter.trim().toLocaleLowerCase("pt-BR")));
  const unavailable = variants.filter(variant => variant.stock === 0).length;
  return <section className="vt-catalog vt-stock" aria-label="Controle de estoque">
    <header className="vt-catalog-heading">
      <div><h2>Saldos por variação</h2><p>{variants.length} variações · {unavailable} sem estoque</p></div>
      <button type="button" disabled={!variants.length} onClick={() => { setError(""); setOpen(true); }}>Registrar movimentação</button>
    </header>
    <div className="vt-surface">
      <div className="products-status vitrina-segments" role="group" aria-label="Disponibilidade em estoque">
        <AnimatedBackground activeId={availability}>{[["all", "Todas"], ["available", "Em estoque"], ["out", "Sem estoque"]].map(([id, label]) =>
          <button key={id} data-id={id} type="button" aria-pressed={availability === id} onClick={() => setAvailability(id)}>{label}</button>
        )}</AnimatedBackground>
      </div>
      <div className="vt-toolbar"><label>Buscar variações<input type="search" value={filter} onChange={event => setFilter(event.target.value)} /></label></div>
      {visible.length ? <>
        <ul className="vt-stock-mobile-list" aria-label="Saldos por variação">
          {visible.map(variant => <li className="vt-stock-mobile-card" key={variant.id}>
            <ProductThumbnailLabel src={variant.thumbnail} size={46}><strong>{variant.productName}</strong><small>{[variant.variantName,variant.sku].filter(Boolean).join(" · ")}</small></ProductThumbnailLabel>
            <div className="vt-stock-mobile-meta">
              <div><span>Saldo atual</span><strong>{variant.stock} un.</strong></div>
              <span className="vt-stage" data-visible={variant.stock>0}>
                {variant.stock>0?"Disponível":"Sem estoque"}
              </span>
            </div>
          </li>)}
        </ul>
        <div className="vt-table-scroll vt-stock-desktop-table" tabIndex={0} role="region" aria-label="Saldos por variação">
          <table className="vt-table"><thead><tr><th scope="col">Produto e variação</th><th scope="col">Saldo</th><th scope="col">Disponibilidade</th></tr></thead>
            <tbody>{visible.map(variant => <tr key={variant.id}><th scope="row"><ProductThumbnailLabel src={variant.thumbnail} size={46}><strong>{variant.productName}</strong><small>{[variant.variantName,variant.sku].filter(Boolean).join(" · ")}</small></ProductThumbnailLabel></th><td>{variant.stock} un.</td>
              <td><span className="vt-stage" data-visible={variant.stock>0}>{variant.stock>0?"Em estoque":"Sem estoque"}</span></td></tr>)}</tbody>
          </table>
        </div>
      </> : <p>{variants.length ? "Nenhuma variação corresponde à busca." : "Cadastre um produto para movimentar o estoque."}</p>}
    </div>
    {open && <WorkspaceDrawer title="Movimentar estoque" description="Registre uma entrada ou saída para a variação selecionada." busy={busy} onClose={() => setOpen(false)}>
      <form onSubmit={adjust}>
        <fieldset className="vt-entry-fields" disabled={busy}>
          <label>Produto e variação<select name="variant" required value={selectedVariant} onChange={event => setSelectedVariant(event.target.value)}>
            <option value="">Selecione</option>
            {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.title} ({variant.stock} em estoque)</option>)}
          </select></label>
           {selectedVariant && <div className="product-thumbnail-preview"><ProductThumbnailLabel src={variants.find(v => v.id === selectedVariant)?.thumbnail} size={46}>{variants.find(v => v.id === selectedVariant)?.title}</ProductThumbnailLabel></div>}
           <div className="form-grid">
            <label>Tipo<select name="direction"><option value="in">Entrada</option><option value="out">Saída</option></select></label>
            <label>Quantidade<input name="quantity" type="number" min="1" max="2147483647" step="1" required /></label>
          </div>
          <label>Motivo<input name="reason" required maxLength={160} /></label>
        </fieldset>
        <ActionFeedback kind="error" className="vt-error" message={error}/>
        <footer><button type="button" className="vt-secondary" disabled={busy} onClick={() => setOpen(false)}>Cancelar</button>
          <button disabled={busy}>{busy ? "Registrando…" : "Registrar movimentação"}</button></footer>
      </form>
    </WorkspaceDrawer>}
    <section className="vt-surface vt-stock-history" aria-label="Movimentações recentes">
    <h3>Movimentações recentes</h3>
    {historyError ? <p role="alert">{historyError}</p> : !history.length ? <p>Nenhuma movimentação registrada.</p> : <>
      <ul className="vt-stock-mobile-list vt-stock-history-cards" aria-label="Últimas movimentações de estoque">
        {history.map(entry => {
          const variant=variants.find(item=>item.id===entry.variant_id);
          return <li key={entry.id} className="vt-stock-mobile-card vt-stock-history-card">
            <ProductThumbnailLabel src={variant?.thumbnail} size={42}><strong>{variant?.productName??"Variação removida"}</strong><small>{[variant?.variantName,variant?.sku].filter(Boolean).join(" · ")}</small></ProductThumbnailLabel>
            <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</time>
            <div className="vt-stock-history-facts">
              <span>Movimento <strong data-positive={entry.delta>0}>{entry.delta>0?"+":""}{entry.delta} un.</strong></span>
              <span>Saldo após <strong>{entry.balance} un.</strong></span>
            </div>
            <p className="vt-stock-history-reason">Motivo: {entry.reason}</p>
          </li>;
        })}
      </ul>
      <div className="vt-table-scroll vt-stock-desktop-table" tabIndex={0} role="region" aria-label="Movimentações recentes">
        <table className="vt-table">
          <thead><tr>{["Produto", "Data", "Movimento", "Saldo", "Motivo"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{history.map(entry => <tr key={entry.id}>
            <th scope="row"><ProductThumbnailLabel src={variants.find(variant => variant.id === entry.variant_id)?.thumbnail} size={42}><strong>{variants.find(variant => variant.id === entry.variant_id)?.productName ?? "Variação removida"}</strong><small>{variants.find(variant => variant.id === entry.variant_id)?.variantName ?? ""}</small></ProductThumbnailLabel></th>
            <td>{new Date(entry.created_at).toLocaleString("pt-BR")}</td>
            <td>{entry.delta > 0 ? "+" : ""}{entry.delta}</td><td>{entry.balance}</td><td>{entry.reason}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
    </section>
  </section>;
}
