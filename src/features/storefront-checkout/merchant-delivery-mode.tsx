import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ActionButton } from "../../ui/vitrina/primitives";
import { useActionNotification } from "../../lib/action-feedback-state";

type DeliveryMode = "payment_only" | "payment_and_shipping";

export function MerchantDeliveryMode({ db, shop }: { db: SupabaseClient; shop: string }) {
  const notify = useActionNotification();
  const [mode, setMode] = useState<DeliveryMode | "">("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [expected, setExpected] = useState<DeliveryMode | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoaded(false);
    setFailed(false);
    void db.from("stores").select("checkout_delivery_mode").eq("id", shop)
      .abortSignal(controller.signal).single().then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) { setFailed(true); return; }
        setMode(data.checkout_delivery_mode ?? "");
        setExpected(data.checkout_delivery_mode);
        setLoaded(true);
      });
    return () => controller.abort();
  }, [db, shop]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loaded || !mode || busy) return;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("save_checkout_delivery_mode", {
        shop, mode, expected_mode: expected,
      });
      if (error || data !== mode) throw new Error("Modo não confirmado");
      setExpected(mode);
      notify("success", "Modo do checkout salvo.");
    } catch {
      notify("error", "Não foi possível confirmar o modo. Confira a configuração atual e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="shipping-surface" onSubmit={save} aria-busy={busy || (!loaded && !failed)}>
    <fieldset disabled={!loaded || busy}>
      <legend>Como cobrar pelo checkout</legend>
      <label><input type="radio" name="delivery-mode" checked={mode === "payment_only"} onChange={() => setMode("payment_only")} /> Só pagamento</label>
      <p>Conecte o Mercado Pago. O cliente escolhe retirada ou informa o endereço para entrega. O frete da entrega é combinado após o pedido.</p>
      <label><input type="radio" name="delivery-mode" checked={mode === "payment_and_shipping"} onChange={() => setMode("payment_and_shipping")} /> Pagamento e frete</label>
      <p>Conecte Mercado Pago e Melhor Envio. O frete da entrega é calculado pelo CEP e cobrado junto com os produtos.</p>
    </fieldset>
    {failed && <p role="alert">Não foi possível carregar o modo do checkout. Reabra a tela para tentar novamente.</p>}
    <ActionButton type="submit" variant="primary" busy={busy} disabled={!loaded || !mode || mode === expected}>
      {busy ? "Salvando…" : "Salvar modo do checkout"}
    </ActionButton>
  </form>;
}
