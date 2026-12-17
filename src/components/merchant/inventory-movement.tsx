import {useRef, useState, type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionFeedback} from "../../ui/primitives/surface";
import {useActionNotification as useFeedbackNotification} from "../../lib/action-feedback-state";
import { Button, Choice, Field, Input, Select, Dialog } from "../../ui";
import { EntityIdentity, WorkspaceActions, WorkspaceForm } from "../../ui/patterns/layout";
import { ResilientImage } from "../../features/storefront/shared/resilient-image";
import { Package } from "lucide-react";
import {readOperationalDecision} from "../../features/commerce/operational-authority";
import {commercialMessages} from "../../features/commerce/operation-contract";
import {userErrorMessage} from "../../lib/user-errors";
import {createStockBatch, matchesStockSearch, resumeStockBatch, type StockBatch} from "./stock-batch";

type StockOption = {id: string; title: string; productName: string; variantName?: string | null; sku?: string | null; stock: number; thumbnail?: string | null};
type Props = {
  db: SupabaseClient; shop: string; variants: StockOption[]; open: boolean; busy: boolean;
  setBusy: (value: boolean) => void; onClose: () => void;
  refresh: () => Promise<void>; notify: (message: string) => void;
};

export function InventoryMovement({db, shop, variants, open, busy, setBusy, onClose, refresh, notify}: Props) {
  const feedbackNotify=useFeedbackNotification();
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
  return <Dialog open title="Movimentar estoque" description="Registre entradas ou saídas em uma ou várias variações." busy={busy} onClose={onClose}>
    <WorkspaceForm onSubmit={submit} aria-busy={busy}>
      <fieldset className="pt-form-fieldset" disabled={busy||locked}>
        <Field label="Pesquisar produto ou variação"><Input type="search" placeholder="Nome, tamanho, cor ou SKU" value={query} onChange={event=>{setQuery(event.target.value);setVisibleLimit(100);}}/></Field>
        <WorkspaceActions><Choice label={query.trim()?"Selecionar resultados":"Selecionar todas"} checked={allVisible} disabled={!results.length} onChange={toggleResults}/><Button disabled={!selected.length} onClick={()=>{setSelected([]);setError("");}}>Limpar</Button></WorkspaceActions>
        <p role="status" className="ui-muted">{selected.length} selecionada(s) · {results.length} resultado(s)</p>
        <div className="pt-picker-list" role="region" aria-label="Variações disponíveis" tabIndex={0}>
          {results.length?visibleResults.map(item=><label className="pt-picker-option" key={item.id}><input className="ui-choice-input" type="checkbox" checked={ids.has(item.id)} onChange={()=>toggle(item.id)}/><EntityIdentity image={<ResilientImage sources={item.thumbnail?[item.thumbnail]:[]} alt="" loading="lazy" className="pt-entity-image" fallback={<Package aria-hidden="true"/>}/>} description={[item.variantName,item.sku,item.stock+" em estoque"].filter(Boolean).join(" · ")}>{item.productName}</EntityIdentity></label>):<p>Nenhuma variação encontrada.</p>}
        </div>
        {results.length>visibleLimit&&<Button onClick={()=>setVisibleLimit(count=>count+100)}>Mostrar mais {Math.min(100,results.length-visibleLimit)} de {results.length} variações</Button>}
        <div className="pt-form-grid"><Field label="Tipo"><Select value={direction} onChange={event=>setDirection(event.target.value)}><option value="in">Entrada</option><option value="out">Saída</option></Select></Field>
        <Field label="Quantidade por variação"><Input type="number" min="1" max="2147483647" step="1" required value={quantity} onChange={event=>setQuantity(event.target.value)}/></Field></div>
        <Field label="Motivo"><Input required maxLength={160} value={reason} onChange={event=>setReason(event.target.value)}/></Field>
        {selected.length>0&&<p>Esta quantidade será aplicada individualmente a cada uma das {selected.length} variações selecionadas.</p>}
      </fieldset>
      {(busy||locked)&&<p role="status">{progress} de {pending.current?.items.length??selected.length} movimentações confirmadas.</p>}
      <ActionFeedback notify={feedbackNotify} kind="error" className="ui-field-error" message={error}/>
      <WorkspaceActions>
        <Button disabled={busy} onClick={onClose}>{locked?"Fechar e retomar depois":"Cancelar"}</Button>
        {locked&&<Button disabled={busy} onClick={()=>{if(window.confirm("Encerrar este lote? As movimentações já confirmadas permanecem. Confira os saldos e o histórico antes de iniciar outro lote."))reset();}}>Encerrar lote</Button>}
        <Button type="submit" variant="primary" busy={busy} disabled={!selected.length} feedback={{busyLabel:"Registrando…"}}>{locked?"Retomar movimentação":"Registrar movimentação"}</Button>
      </WorkspaceActions>
    </WorkspaceForm>
  </Dialog>;
}
