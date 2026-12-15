import {useRef, useState, type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionFeedback} from "../../ui/vitrina/action-feedback";
import {ActionButton} from "../../ui/vitrina/primitives";
import {WorkspaceDrawer} from "../../ui/vitrina/workspace-drawer";
import {ProductThumbnailLabel} from "../../ui/vitrina/product-thumbnail";
import {readOperationalDecision} from "../../features/commerce/operational-authority";
import {commercialMessages} from "../../features/commerce/operation-contract";
import {userErrorMessage} from "../../lib/user-errors";
import {createStockBatch, matchesStockSearch, resumeStockBatch, type StockBatch} from "./stock-batch";
import "./inventory-movement.css";

type StockOption = {id: string; title: string; productName: string; variantName?: string | null; sku?: string | null; stock: number; thumbnail?: string | null};
type Props = {
  db: SupabaseClient; shop: string; variants: StockOption[]; open: boolean; busy: boolean;
  setBusy: (value: boolean) => void; onClose: () => void;
  refresh: () => Promise<void>; notify: (message: string) => void;
};

export function InventoryMovement({db, shop, variants, open, busy, setBusy, onClose, refresh, notify}: Props) {
  const [query, setQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [selected, setSelected] = useState<string[]>([]);
  const [direction, setDirection] = useState("in");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const pending = useRef<StockBatch | null>(null);
  const running = useRef(false);
  const results = variants.filter(item => matchesStockSearch(item.title, query));
  const visibleResults = results.slice(0, visibleLimit);
  const ids = new Set(selected);
  const locked = Boolean(pending.current);
  const allVisible = results.length > 0 && results.every(item => ids.has(item.id));

  function toggle(id: string) {
    setSelected(old => old.includes(id) ? old.filter(value => value !== id) : [...old, id]);
    setError("");
  }

  function toggleResults() {
    const resultIds = new Set(results.map(item => item.id));
    setSelected(old => allVisible ? old.filter(id => !resultIds.has(id)) : [...new Set([...old, ...resultIds])]);
    setError("");
  }

  function reset() {
    pending.current = null;
    setSelected([]); setQuery(""); setVisibleLimit(100); setDirection("in"); setQuantity(""); setReason(""); setProgress(0); setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || busy) return;
    const delta = Number(quantity) * (direction === "out" ? -1 : 1);
    if (!pending.current && (!selected.length || !quantity.trim() || !Number.isSafeInteger(delta) || !delta || Math.abs(delta) > 2147483647 || !reason.trim())) {
      setError("Selecione as variações, informe uma quantidade inteira positiva e o motivo.");
      return;
    }
    if (!pending.current && selected.some(id => !variants.some(item => item.id === id))) {
      setError("A seleção mudou. Limpe a seleção e escolha as variações novamente.");
      return;
    }
    running.current = true; setBusy(true); setError("");
    try {
      const right = await readOperationalDecision(db, shop, "catalog.stock.write");
      if (!right.allowed) {setError(commercialMessages[right.code ?? "COMMERCIAL_NOT_READY"]); return;}
      const batch = pending.current ?? createStockBatch(selected, delta, reason);
      pending.current = batch;
      await resumeStockBatch(batch, async item => {
        const {data: confirmed, error: rpcError} = await db.rpc("adjust_catalog_stock_with_operation", {
          shop, variation: item.variation, quantity: batch.quantity, reason: batch.reason, operation_id: item.operationId,
        });
        if (rpcError || !Number.isSafeInteger(confirmed) || confirmed < 0) {
          throw new Error(userErrorMessage(rpcError, "Não foi possível confirmar a movimentação."));
        }
        setProgress(batch.completed + 1);
      });
      const count = batch.items.length;
      reset(); onClose();
      notify(count === 1 ? "Movimentação registrada e saldo confirmado." : count + " variações com movimentação confirmada.");
    } catch (failure) {
      const batch = pending.current;
      setError((batch ? batch.completed + " de " + batch.items.length + " confirmadas. " : "") +
        (failure instanceof Error ? failure.message : "Não foi possível confirmar a movimentação.") +
        (batch ? " Tente novamente para retomar sem repetir as já confirmadas." : ""));
    } finally {
      try {await refresh();} catch { /* The confirmed server result remains authoritative. */ }
      running.current = false; setBusy(false);
    }
  }

  if (!open) return null;
  return <WorkspaceDrawer title="Movimentar estoque" description="Registre entradas ou saídas em uma ou várias variações." busy={busy} onClose={onClose}>
    <form onSubmit={submit} aria-busy={busy}>
      <fieldset className="vt-entry-fields" disabled={busy || locked}>
        <label>Pesquisar produto ou variação<input type="search" placeholder="Nome, tamanho, cor ou SKU" value={query} onChange={event => {setQuery(event.target.value);setVisibleLimit(100);}}/></label>
        <div className="vt-stock-picker">
          <div className="vt-stock-picker-actions">
            <label className="vt-option"><input type="checkbox" checked={allVisible} disabled={!results.length} onChange={toggleResults}/>{query.trim() ? "Selecionar resultados" : "Selecionar todas"}</label>
            <ActionButton type="button" variant="secondary" className="vt-secondary" disabled={!selected.length} onClick={() => {setSelected([]); setError("");}}>Limpar</ActionButton>
          </div>
          <p role="status">{selected.length} selecionada(s) · {results.length} resultado(s)</p>
          <div className="vt-stock-picker-list" role="region" aria-label="Variações disponíveis" tabIndex={0}>
            {results.length ? visibleResults.map(item => <label className="vt-stock-picker-option" key={item.id}>
              <input type="checkbox" checked={ids.has(item.id)} onChange={() => toggle(item.id)}/>
              <ProductThumbnailLabel src={item.thumbnail} size={42}>
                <strong>{item.productName}</strong><small>{[item.variantName, item.sku].filter(Boolean).join(" · ")}</small>
                <small>{item.stock} em estoque</small>
              </ProductThumbnailLabel>
            </label>) : <p>Nenhuma variação encontrada.</p>}
          </div>
          {results.length > visibleLimit && <ActionButton type="button" variant="secondary" className="vt-secondary" onClick={() => setVisibleLimit(count => count + 100)}>
            Mostrar mais {Math.min(100, results.length - visibleLimit)} de {results.length} variações
          </ActionButton>}
        </div>
        <div className="form-grid">
          <label>Tipo<select value={direction} onChange={event => setDirection(event.target.value)}><option value="in">Entrada</option><option value="out">Saída</option></select></label>
          <label>Quantidade por variação<input type="number" min="1" max="2147483647" step="1" required value={quantity} onChange={event => setQuantity(event.target.value)}/></label>
        </div>
        <label>Motivo<input required maxLength={160} value={reason} onChange={event => setReason(event.target.value)}/></label>
        {selected.length > 0 && <p>Esta quantidade será aplicada individualmente a cada uma das {selected.length} variações selecionadas.</p>}
      </fieldset>
      {(busy || locked) && <p role="status">{progress} de {pending.current?.items.length ?? selected.length} movimentações confirmadas.</p>}
      <ActionFeedback kind="error" className="vt-error" message={error}/>
      <footer>
        <ActionButton type="button" variant="secondary" className="vt-secondary" disabled={busy} onClick={onClose}>{locked ? "Fechar e retomar depois" : "Cancelar"}</ActionButton>
        {locked && <ActionButton type="button" variant="secondary" className="vt-secondary" disabled={busy} onClick={() => {
          if (window.confirm("Encerrar este lote? As movimentações já confirmadas permanecem. Confira os saldos e o histórico antes de iniciar outro lote.")) reset();
        }}>Encerrar lote</ActionButton>}
        <ActionButton type="submit" variant="primary" busy={busy} disabled={!selected.length} feedback={{busyLabel:"Registrando…"}}>{locked ? "Retomar movimentação" : "Registrar movimentação"}</ActionButton>
      </footer>
    </form>
  </WorkspaceDrawer>;
}
