import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CreditCard, Truck, MessageCircle } from "lucide-react";
import { ActionButton, InlineStatus, Panel, useActionLock } from "../../ui/vitrina/primitives";
import { useActionNotification } from "../../lib/action-feedback-state";

import { saveDeliveryMode, type DeliveryMode } from "./delivery-mode-client";

const choices = [
  { value: "whatsapp", title: "Finalizar pelo WhatsApp", description: "O cliente monta a sacola e envia o pedido pelo WhatsApp. Sem cobrança online ou integração obrigatória.", Icon: MessageCircle },
  { value: "payment_only", title: "Só pagamento", description: "Receba pelo Mercado Pago. O cliente escolhe retirada ou combina a entrega com a loja.", Icon: CreditCard },
  { value: "payment_and_shipping", title: "Pagamento e frete", description: "Calcule pelo Melhor Envio e cobre o frete junto com os produtos.", Icon: Truck },
] as const;

export function MerchantDeliveryMode({ db, shop, onSavedMode }: { db: SupabaseClient; shop: string; onSavedMode?: (mode: DeliveryMode | null) => void }) {
  const notify = useActionNotification();
  const [mode, setMode] = useState<DeliveryMode | "">("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock=useActionLock();
  const [confirmed,setConfirmed]=useState(false);
  const [failed, setFailed] = useState(false);
  const [expected, setExpected] = useState<DeliveryMode | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoaded(false);setConfirmed(false);
    setFailed(false);
    void db.from("stores").select("checkout_delivery_mode").eq("id", shop)
      .abortSignal(controller.signal).single().then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) { setFailed(true); return; }
        setMode(data.checkout_delivery_mode ?? "");
        setExpected(data.checkout_delivery_mode);
        onSavedMode?.(data.checkout_delivery_mode);
        setLoaded(true);
      });
    return () => controller.abort();
  }, [db, shop, onSavedMode]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loaded || !mode || busy) return;
    if(!lock.acquire())return;
    setBusy(true);setConfirmed(false);
    try {
      const result = await saveDeliveryMode(db, { shop, mode, expected_mode: expected });
      if (result.error?.code === "42501") {
        const { data: current } = await db.auth.getSession();
        notify("error", current.session
          ? "Não foi possível autorizar esta alteração. Sua sessão continua conectada."
          : "Sua sessão foi encerrada. Entre para continuar.");
        return;
      }
      if (result.error?.message?.includes("WHATSAPP_CONTACT_REQUIRED")) {
        notify("error", "Salve o número do WhatsApp em Configurações gerais → Dados e contatos e publique a loja antes de ativar esta opção.");
        return;
      }
      if (result.error?.message?.includes("STORE_CONCURRENT_EDIT")) {
        const { data } = await db.from("stores").select("checkout_delivery_mode").eq("id", shop).single();
        if (data) { setExpected(data.checkout_delivery_mode); onSavedMode?.(data.checkout_delivery_mode); }
        notify("error", "O modo mudou em outra aba. Confira sua escolha e salve novamente.");
        return;
      }
      if (result.error || result.data !== mode) throw new Error("Modo não confirmado");
      setExpected(mode);setConfirmed(true);
      onSavedMode?.(mode);
      notify("success", "Modo do checkout salvo.");
    } catch {
      notify("error", "Não foi possível confirmar o modo. Confira a configuração atual e tente novamente.");
    } finally {
      lock.release();setBusy(false);
    }
  }

  return <Panel title="Como finalizar os pedidos">
    <form className="checkout-mode-form" onSubmit={save} aria-busy={busy || (!loaded && !failed)}>
      <fieldset className="checkout-mode-options" aria-label="Modo do checkout" disabled={!loaded || busy}>
        {choices.map(({ value, title, description, Icon }) => (
          <label key={value} className="checkout-mode-option">
            <Icon size={20} aria-hidden="true" />
            <span><strong>{title}</strong><small>{description}</small></span>
            <input type="radio" name="delivery-mode" value={value} checked={mode === value} onChange={() => {setConfirmed(false);setMode(value);}} />
          </label>
        ))}
      </fieldset>
      {failed && <InlineStatus tone="danger">Não foi possível carregar o modo. Atualize a página e tente novamente.</InlineStatus>}
      <footer className="checkout-mode-actions">
        <ActionButton type="submit" variant="primary" busy={busy} feedback={{busyLabel:"Salvando…",successLabel:"Salvo",confirmed:confirmed&&mode===expected}} disabled={!loaded || !mode || mode === expected}>
          Salvar modo do checkout
        </ActionButton>
      </footer>
    </form>
  </Panel>;
}
